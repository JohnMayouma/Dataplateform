# User stories

Le projet est découpé en user stories. Chaque story correspond à un commit de l'historique Git
(`git log --oneline`), dont le message commence par son identifiant (`US-01`, `US-02`...). US-03 et US-04 partagent le
même commit, car le partitionnement est écrit au cœur de la boucle d'extraction.

Rôles :
- **Administrateur** : gère la plateforme (sources, utilisateurs, paramètres).
- **Data engineer** : extrait et stocke les données.
- **Analyste** : interroge les données en SQL.

| # | User story | Partie du sujet |
|---|---|---|
| US-00 | Socle technique : lancer toute la plateforme en local avec Docker | Architecture cible |
| US-01 | Configurer et tester une connexion SQL Server | Partie 1 |
| US-02 | Explorer les tables d'une source et leurs colonnes | Partie 1 |
| US-03 | Extraire une table par lots vers Parquet dans le stockage objet | Partie 2 |
| US-04 | Partitionner les données extraites | Partie 2 |
| US-05 | Suivre l'état d'une extraction | Partie 2 |
| US-06 | Enregistrer les tables dans un catalogue et les interroger avec Trino | Partie 3 |
| US-07 | Piloter les extractions par une API REST | Partie 4 |
| US-08 | Comparer les performances des stratégies de stockage | Partie 5 |
| US-09 | Bonus : Iceberg, chargement incrémental, évolution de schéma, statistiques, relance | Bonus |
| US-10 | Sélectionner les colonnes et filtrer les lignes à extraire | Objectif « Sélectionner les données » |
| US-11 | Se connecter avec un compte et des droits selon son rôle | Complément |
| US-12 | Administrer la plateforme : utilisateurs, paramètres, journal, tableau de bord | Complément |
| US-13 | Explorer une base réelle : le dataset Kaggle Olist | Complément |
| US-14 | Interface claire et cohérente avec le wireframe | Wireframe |

---

## US-00 : Socle technique
**En tant que** data engineer, **je veux** lancer toute la plateforme avec une seule commande Docker,
**afin de** travailler en local sans rien installer d'autre.

Critères d'acceptation :
- `docker compose up -d --build` démarre SQL Server, le stockage S3 (RustFS), Hive Metastore, Trino et le backend.
- `./init_db.sh` crée les tables Customer, Invoice et Payment et les remplit de données fictives (100 000 clients,
  1 000 000 de factures, 700 000 paiements).

## US-01 : Configurer et tester une connexion SQL Server
**En tant qu'**administrateur, **je veux** enregistrer une base SQL Server et tester la connexion,
**afin de** savoir si la plateforme peut la lire avant de l'utiliser.

Critères d'acceptation :
- Le formulaire demande l'hôte, le port, la base, l'utilisateur et le mot de passe. Les champs obligatoires sont vérifiés.
- Le test se déroule en 4 étapes affichées : joindre le serveur, sécuriser, s'authentifier, ouvrir la base.
- En cas d'échec, l'étape fautive et le message technique sont affichés.
- La liste des sources affiche le statut du dernier test, avec une recherche et des filtres.

## US-02 : Explorer une source
**En tant que** data engineer, **je veux** voir les tables d'une source, leur nombre de lignes et leurs colonnes
typées, **afin de** choisir la table à extraire.

Critères d'acceptation :
- `GET /sources/{id}/tables` liste les tables.
- Les colonnes s'affichent avec leur type et leur caractère nullable.
- Un bouton « Extraire cette table » ouvre le formulaire d'extraction.

## US-03 : Extraire une table par lots vers Parquet
**En tant que** data engineer, **je veux** extraire une table par lots et la stocker en Parquet dans le stockage
objet, **afin de** ne jamais charger toute la table en mémoire.

Critères d'acceptation :
- Les lignes sont lues par lots (`fetchmany`), et chaque lot est converti puis écrit.
- Les formats proposés sont Parquet (snappy, gzip, zstd ou aucune compression) et CSV, ce dernier pour comparer.
- Les fichiers sont rangés dans `s3://datalake/<source>/<table>/`.

## US-04 : Partitionner les données
**En tant que** data engineer, **je veux** partitionner une table selon une colonne, **afin que** les requêtes ne
lisent que les dossiers utiles.

Critères d'acceptation :
- Un dossier `colonne=valeur` est créé par valeur de la colonne choisie.
- Une colonne de date peut être partitionnée par jour ou par mois.
- Les partitions sont déclarées dans le catalogue.

## US-05 : Suivre une extraction
**En tant que** data engineer, **je veux** suivre l'avancement d'une extraction, **afin de** savoir si elle est
en cours, terminée ou en erreur.

Critères d'acceptation :
- Les statuts possibles sont : en attente, en cours, terminé, en erreur.
- La progression s'affiche en direct : lignes lues, étape en cours, durée.
- En cas d'erreur, le message est affiché.

## US-06 : Catalogue et requêtes SQL avec Trino
**En tant qu'**analyste, **je veux** interroger les données extraites en SQL, **afin de** les analyser sans toucher
à la base source.

Critères d'acceptation :
- Chaque extraction enregistre la table dans Hive Metastore. Le simple dépôt de fichiers ne suffit pas.
- Trino lit les tables dans les catalogues `hive` et `iceberg`.
- La console SQL accepte les requêtes de lecture seulement, et propose des exemples et un historique.
- La page Storage liste les tables avec leurs colonnes, un aperçu, leurs fichiers et leurs partitions.

## US-07 : API REST
**En tant que** développeur, **je veux** déclencher et suivre les opérations par une API REST, **afin de**
les automatiser.

Critères d'acceptation :
- Les endpoints du sujet existent : `GET /sources`, `GET /sources/{id}/tables`, `POST /storage/jobs`,
  `GET /storage/jobs/{id}`, `GET /storage/jobs/{id}/result`.
- L'exemple de demande du sujet est accepté tel quel.
- Le résultat donne le statut, l'emplacement, le nombre de fichiers, la taille, les temps et le schéma.

## US-08 : Comparer les performances
**En tant que** data engineer, **je veux** comparer les formats et les stratégies de stockage, **afin de**
choisir la meilleure configuration.

Critères d'acceptation :
- Les comparaisons portent sur : CSV et Parquet, avec ou sans partitionnement, avec ou sans compression, plusieurs
  tailles de lots.
- Pour chaque scénario, on mesure la taille, le temps d'extraction, le temps de chargement et le temps de 3 requêtes
  SQL (médiane de 3 exécutions).
- Les résultats sont présentés dans un tableau et expliqués : page Performance et `docs/RAPPORT_PERFORMANCE.md`.

## US-09 : Bonus
**En tant que** data engineer, **je veux** des fonctions avancées de gestion des tables, **afin de** fiabiliser
les chargements.

Critères d'acceptation :
- **Iceberg** : tables Apache Iceberg avec snapshots, et comparaison avec les autres stratégies.
- **Chargement incrémental** : seules les lignes plus récentes que la dernière valeur extraite sont lues.
- **Évolution de schéma** : une nouvelle colonne de la source est ajoutée à la table du catalogue.
- **Statistiques** : nombre de valeurs nulles, minimum et maximum par colonne.
- **Relance** : un job en échec peut être relancé avec les mêmes paramètres.

## US-10 : Sélectionner les données à extraire
**En tant que** data engineer, **je veux** choisir les colonnes et filtrer les lignes, **afin de** n'extraire
que les données utiles.

Critères d'acceptation :
- On peut cocher les colonnes à extraire et ajouter des filtres (`=`, `<>`, `<`, `>`, `LIKE`, `IS NULL`...),
  combinés avec AND.
- Un aperçu donne le nombre de lignes concernées avant de lancer l'extraction.
- Les filtres sont paramétrés, donc aucune injection SQL n'est possible.

## US-11 : Connexion et rôles
**En tant qu'**utilisateur, **je veux** me connecter avec mon compte, **afin que** seules les personnes autorisées
accèdent aux données.

Critères d'acceptation :
- L'écran de connexion utilise une session par cookie `HttpOnly`, et les mots de passe sont hachés (PBKDF2).
- Il y a deux rôles :
  - **administrateur** : tous les droits ;
  - **utilisateur** : explorer, extraire et interroger.
- Les droits sont vérifiés côté serveur : erreur 401 sans session, 403 sans le bon rôle.

## US-12 : Administrer la plateforme
**En tant qu'**administrateur, **je veux** gérer les comptes et suivre l'activité, **afin de** garder la maîtrise
de la plateforme.

Critères d'acceptation :
- Gestion des utilisateurs : création, rôle, désactivation, mot de passe, suppression. Le dernier administrateur ne
  peut pas être supprimé.
- Paramètres : valeurs par défaut des extractions, limite de la console SQL, durée de session, état des services.
- Journal d'activité : connexions, extractions, requêtes et actions d'administration.
- Tableau de bord : indicateurs, extractions des 14 derniers jours, derniers jobs, volumes stockés.

## US-13 : Base réelle Kaggle Olist
**En tant que** data engineer, **je veux** brancher une vraie base de données, **afin de** tester la plateforme
sur des données réelles.

Critères d'acceptation :
- `./init_olist.sh` télécharge le dataset Kaggle Olist, crée la base `OLIST` et charge ses 9 tables (environ
  100 000 commandes).
- Les accents portugais sont conservés de bout en bout, jusque dans Trino.

## US-14 : Interface
**En tant qu'**utilisateur, **je veux** une interface claire et fidèle au wireframe, **afin de** m'y retrouver
facilement.

Critères d'acceptation :
- Les couleurs sont monochromes comme le wireframe, avec du rouge seulement pour les erreurs.
- Le frontend est en JavaScript natif découpé en modules : pages, services, composants. Il n'utilise aucun framework.
