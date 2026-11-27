# Data Platform

Plateforme qui extrait des tables d'une base **SQL Server**, les stocke au format **Parquet** dans un stockage objet
compatible S3, les enregistre dans un **catalogue** (Hive Metastore) et les rend interrogeables en SQL avec **Trino**.
Tout tourne en local avec Docker.

## Architecture

```mermaid
flowchart LR
    user([Utilisateur])

    subgraph app["Application (conteneur backend, port 8000)"]
        ui["Interface web<br/>JavaScript natif"]
        api["API REST<br/>FastAPI"]
        svc["Services<br/>extraction par lots, Parquet,<br/>auth, benchmarks"]
        meta[("SQLite<br/>sources, jobs, utilisateurs")]
        ui --> api --> svc
        svc --- meta
    end

    src[("SQL Server<br/>base source")]
    s3[("RustFS<br/>stockage S3<br/>fichiers Parquet")]
    hms["Hive Metastore<br/>catalogue des tables"]
    trino["Trino<br/>moteur SQL"]

    user --> ui
    svc -- "1. lecture par lots" --> src
    svc -- "2. écriture Parquet" --> s3
    svc -- "3. création des tables" --> trino
    trino -- "enregistre le schéma" --> hms
    trino -- "lit les fichiers" --> s3
    svc -- "4. requêtes SQL" --> trino
```

**Le trajet d'une donnée :**
1. Le service lit la table SQL Server par lots, sans la charger entièrement en mémoire.
2. Chaque lot est converti en fichier Parquet (compression, partitionnement) et envoyé dans RustFS.
3. Trino déclare la table dans Hive Metastore : le catalogue sait où sont les fichiers et quel est le schéma.
4. La console SQL envoie les requêtes à Trino, qui lit directement les fichiers Parquet dans RustFS.

| Couche | Technologie | Dossier |
|---|---|---|
| Interface | JavaScript natif (modules ES) | `frontend/` |
| API et logique métier | FastAPI : routes, services, schémas | `backend/app/` |
| Source de données | SQL Server 2022 | `database/` |
| Stockage objet | RustFS (API S3) | volume Docker |
| Catalogue | Hive Metastore | `hive/` |
| Moteur SQL | Trino (catalogues `hive` et `iceberg`) | `trino/` |

## Lancer le projet

Prérequis : Docker (au moins 6 Go de RAM alloués).

```bash
cp .env.example .env           # mots de passe des services (valeurs de développement, à adapter)
docker compose up -d --build   # démarre tous les services (le premier lancement est long : téléchargement des images)
./init_db.sh                   # crée les tables et génère les données fictives (à faire une seule fois)
```

Le découpage du projet en user stories est décrit dans [docs/USER_STORIES.md](docs/USER_STORIES.md).

Puis ouvrir **http://localhost:8000** (interface web) et se connecter avec le compte administrateur créé au premier
démarrage :

- identifiant : **`admin`**
- mot de passe : valeur de **`ADMIN_PASSWORD`** dans `.env` (par défaut `Admin_2026!`). Changez-le ensuite dans
  *Mon profil*.

| Service | Adresse | Rôle |
|---|---|---|
| Interface + API | http://localhost:8000 (docs API : `/docs`) | application |
| SQL Server | localhost:1433 (`sa` / voir `.env`) | base source |
| RustFS (S3) | http://localhost:9000, console http://localhost:9001 (`admin` / `admin12345`) | stockage objet |
| Hive Metastore | localhost:9083 | catalogue de données |
| Trino | http://localhost:8080 | moteur SQL |

> **Pourquoi RustFS et pas MinIO ?** L'image Docker officielle de MinIO n'est plus publiée. RustFS est une alternative
> open source qui expose la même API S3 (le code utilise `boto3` et n'a pas de dépendance à MinIO).

### Lancer le frontend seul (développement)

Le frontend est aussi servi par le backend sur http://localhost:8000. Pour le lancer à part :

```bash
cd frontend
python3 dev-server.py            # http://localhost:5173
```

Ce petit serveur (Python standard, aucune installation) sert les fichiers et transmet les appels à l'API
(et le cookie de session) au backend (`--api http://localhost:8000` par défaut).
Le backend doit donc tourner pour afficher des données.

## Deuxième source : le dataset Kaggle Olist

En plus de la base de test `ERP_PROD` (Customer / Invoice / Payment, données fictives), la plateforme peut explorer
une vraie base : le [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
(≈ 100 000 commandes passées sur une marketplace brésilienne entre 2016 et 2018).

```bash
./init_olist.sh     # télécharge le dataset (~45 Mo), crée la base OLIST et charge les 9 tables (~30 s)
```

Puis, en administrateur, *Data Sources → Ajouter une source* : nom `olist`, hôte `sqlserver`, port `1433`,
base `OLIST`, utilisateur `sa`, mot de passe de `.env`.

| Table | Lignes | Contenu |
|---|---|---|
| `orders` | 99 441 | commandes : statut et dates (achat, validation, expédition, livraison) |
| `order_items` | 112 650 | articles de chaque commande : produit, vendeur, prix, frais de port |
| `payments` | 103 886 | paiements : moyen (carte, boleto…), nombre de mensualités, montant |
| `reviews` | 99 224 | avis clients : note de 1 à 5 et commentaire (en portugais) |
| `customers` | 99 441 | clients : ville, État, code postal |
| `products` | 32 951 | produits : catégorie, dimensions, poids |
| `sellers` | 3 095 | vendeurs : ville, État |
| `geolocation` | 1 000 163 | coordonnées GPS par code postal |
| `category_translation` | 71 | catégories de produits portugais → anglais |

Deux préparations sont faites par `database/olist/clean_csv.py` avant le chargement :
- **Retours à la ligne** : ceux qui sont à l'intérieur des commentaires d'avis sont remplacés par un espace, car
  l'importeur de SQL Server les gère mal.
- **Encodage** : les fichiers sont convertis en UTF-16. Sous Linux, `BULK INSERT` ne sait pas lire l'UTF-8 et
  abîmerait les accents (« Não » deviendrait « N├úo »).

La base utilise une collation UTF-8 (`Latin1_General_100_CI_AS_SC_UTF8`).

## Comptes, rôles et sécurité

| Rôle | Peut faire |
|---|---|
| **Administrateur** | tout, plus : ajouter des sources, supprimer des tables, lancer le benchmark, gérer les utilisateurs, modifier les paramètres, lire le journal d'activité |
| **Utilisateur** | consulter, tester une source, explorer, extraire, relancer un job, interroger en SQL |

- Les mots de passe sont **hachés** (PBKDF2-SHA256, 200 000 itérations, sel aléatoire), jamais stockés en clair.
- La session est un cookie `HttpOnly` + `SameSite=Lax`. Côté serveur, seule l'empreinte SHA-256 du jeton est gardée.
  Durée réglable dans *Paramètres*.
- Toutes les routes de l'API demandent une session, sauf `/auth/login`. Les droits sont vérifiés **côté serveur**
  (l'interface masque seulement les boutons inutiles).
- Désactiver un compte le déconnecte immédiatement. Impossible de supprimer, désactiver ou rétrograder le dernier
  administrateur actif, ni son propre compte.
- Le **journal d'activité** garde les connexions (réussies ou refusées), extractions, requêtes SQL, suppressions et
  actions d'administration.

Pages de l'interface : Tableau de bord · Data Sources · Source Explorer · Storage · Storage Jobs · Console SQL ·
Performance · Mon profil · et pour les administrateurs : Utilisateurs · Journal d'activité · Paramètres (valeurs par
défaut d'extraction, limite de la console SQL, durée de session, état des services).

## Fonctionnalités (par partie du sujet)

1. **Connexion et exploration** : ajout d'une source SQL Server, test de connexion en 4 étapes (serveur, chiffrement,
   authentification, base), liste des tables, colonnes et types.
   **Sélection des données** : choix des colonnes à extraire, filtres sur les lignes (`=`, `<>`, `<`, `>`, `LIKE`, `IS NULL`...
   combinés avec AND) et aperçu du nombre de lignes avant de lancer l'extraction.
2. **Extraction et stockage** : lecture par lots (`fetchmany`, la table n'est jamais chargée entièrement), conversion en
   Parquet (ou CSV pour comparer), envoi dans `s3://datalake/<source>/<table>/`, partitionnement par colonne
   (dossiers `colonne=valeur`), suivi de l'état des jobs (en attente, en cours, terminé, en erreur).
3. **Accès SQL** : chaque job enregistre la table dans le Hive Metastore ; Trino la lit directement dans les fichiers.
   Console SQL dans l'interface.
4. **API REST** : voir ci-dessous.
5. **Performance** : page *Performance* + rapport [docs/RAPPORT_PERFORMANCE.md](docs/RAPPORT_PERFORMANCE.md).
6. **Bonus** : Apache Iceberg, chargement incrémental, évolution de schéma, statistiques, relance d'un job en échec.

## API

| Méthode | Route | Description |
|---|---|---|
| GET | `/sources` | liste des sources |
| POST | `/sources` | ajoute une source |
| POST | `/sources/test` · `/sources/{id}/test` | teste une connexion |
| GET | `/sources/{id}/tables` | tables d'une source |
| GET | `/sources/{id}/tables/{table}/columns` | colonnes et types |
| POST | `/sources/{id}/tables/{table}/preview` | nombre de lignes et exemple pour une sélection (colonnes + filtres) |
| POST | `/storage/jobs` | lance une extraction |
| GET | `/storage/jobs` · `/storage/jobs/{id}` | liste / statut d'un job |
| GET | `/storage/jobs/{id}/result` | statut + informations sur les données stockées |
| POST | `/storage/jobs/{id}/retry` | relance un job en échec (bonus) |
| GET/DELETE | `/storage/tables/...` | tables du catalogue |
| POST | `/query` | requête SQL en lecture seule via Trino |
| POST | `/benchmarks/run` · GET `/benchmarks/latest` | benchmark de performance |
| POST | `/auth/login` · `/auth/logout` · GET/PUT `/auth/me` · POST `/auth/me/password` | connexion et profil |
| GET/POST/PUT/DELETE | `/users` · `/users/{id}` · POST `/users/{id}/password` | utilisateurs (admin) |
| GET/PUT | `/settings` · GET `/system/health` | paramètres et état des services |
| GET | `/activity` · `/dashboard` | journal d'activité (admin) et tableau de bord |

Exemple de demande (on se connecte d'abord, le cookie est gardé dans `cookies.txt`) :

```bash
curl -c cookies.txt -X POST localhost:8000/auth/login -H 'content-type: application/json' \
  -d '{"username": "admin", "password": "Admin_2026!"}'
curl -b cookies.txt -X POST localhost:8000/storage/jobs -H 'content-type: application/json' -d '{
  "source_id": "sqlserver",
  "table": "Invoice",
  "format": "parquet",
  "partition_by": ["invoice_date"]
}'
```

Sélection des données (facultatif) : `columns` (liste de colonnes, toutes par défaut) et `filters`
(filtres sur les lignes, combinés avec AND) :

```json
{"source_id": "sqlserver", "table": "Invoice", "columns": ["invoice_id", "amount", "status"],
 "filters": [{"column": "invoice_date", "operator": ">=", "value": "2026-01-01"},
             {"column": "status", "operator": "=", "value": "PAID"}]}
```

Les filtres ne sont jamais écrits tels quels dans le SQL : la colonne et l'opérateur sont vérifiés, la valeur est
convertie dans le type de la colonne et transmise en paramètre (pas d'injection SQL possible). Une colonne utilisée pour
le partitionnement ou le suivi incrémental doit faire partie des colonnes extraites.

Options supplémentaires : `compression` (`snappy`, `gzip`, `zstd`, `none`), `batch_size`, `partition_granularity`
(`day` ou `month` pour les dates), `mode` (`overwrite` ou `append`), `incremental_column`, `table_format`
(`hive` ou `iceberg`), `target_table`.

Ensuite : `SELECT * FROM hive.sqlserver.invoice LIMIT 10` dans la console SQL ou avec
`docker exec -it trino trino`.

## Structure du projet

```
docker-compose.yml     services Docker
database/              scripts SQL (tables + données fictives)
backend/app/
  main.py                   assemble l'application (routes, démarrage, interface web)
  schemas.py                modèles des requêtes reçues par l'API
  api/                      couche HTTP : une route par domaine, aucune logique métier lourde
    sources.py                /sources : connexion, test, exploration des tables
    jobs.py                   /storage/jobs : créer, suivre, résultat, relancer
    catalog.py                /storage/tables : tables du catalogue, détail, suppression
    query.py                  /query : console SQL (lecture seule)
    benchmarks.py             /benchmarks : lancer et lire la comparaison
    auth.py                   /auth : connexion, déconnexion, profil, mot de passe
    users.py                  /users : gestion des comptes (admin)
    admin.py                  /settings, /system/health, /activity, /dashboard
    deps.py                   utilisateur connecté et contrôle du rôle administrateur
  services/                 logique métier et accès aux systèmes externes
    extractor.py              extraction par lots -> Parquet/CSV -> S3 -> catalogue
    selection.py              choix des colonnes et filtres paramétrés sur les lignes
    benchmark.py              scénarios et mesures de la Partie 5
    sources.py                lecture des sources enregistrées
    auth.py · users.py        mots de passe hachés, sessions, comptes et rôles
    settings.py · activity.py paramètres de la plateforme, journal d'activité
    health.py · dashboard.py  état des services, chiffres du tableau de bord
    sqlserver.py              accès à SQL Server
    s3.py                     accès au stockage objet
    trino_client.py           création des tables dans le catalogue, requêtes
    typemap.py                types SQL Server -> Arrow / Trino
  core/                     configuration (variables d'environnement) et base SQLite de suivi

frontend/                   interface web en JavaScript natif (modules ES, sans framework ni build)
  index.html                  page unique : écran de connexion + application (menu, barre du haut, contenu)
  css/                        base.css (thème : variables de couleurs) · layout.css · components.css · pages.css
  js/
    main.js                   point d'entrée : connexion, puis application selon le rôle
    core/                     routeur par hash (pages réservées aux admins), contexte de page, actions globales
    services/                 appels à l'API (un fichier par domaine) : les pages ne font jamais de fetch
    pages/                    une page = un module qui exporte mount(ctx) : login, dashboard, profile, sources/,
                              explorer, extract/, jobs/, storage/, sql/, performance/, admin/ (users, activity, settings)
    components/               layout (menu, menu utilisateur), modal, toast, icons, badges, progression, étapes...
    state/                    utilisateur connecté et paramètres, requête SQL en attente
    utils/                    échappement HTML, formats de dates / tailles / durées
hive/ trino/           configuration du catalogue et de Trino
```

## Choix et limites

- Les mots de passe des sources sont enregistrés **en clair** dans SQLite : acceptable pour un projet local, à chiffrer
  (ou à stocker dans un coffre) en production.
- Les accès S3 de Trino et du metastore utilisent les identifiants de `.env` (valeurs de développement).
- En mode `overwrite`, les anciens fichiers sont supprimés au début du job : pendant l'extraction la table est
  incomplète. Une version de production écrirait dans un dossier temporaire puis basculerait.
- Un partitionnement par jour crée un fichier par jour (730 fichiers pour Invoice) : voir le rapport de performance.
- Le suivi des jobs est en mémoire dans un thread : si le backend redémarre pendant un job, il reste « en cours ».
