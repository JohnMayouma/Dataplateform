# Rapport de performance

## Protocole

- Table testée : `Invoice` (1 000 000 de lignes, 5 colonnes) extraite de SQL Server vers le stockage objet.
- 14 scénarios, lancés depuis la page **Performance** (ou `POST /benchmarks/run`). Le code est dans `backend/app/services/benchmark.py`.
- Machine : Docker Desktop, 4 CPU, 8 Go de RAM, tous les services (SQL Server, Trino, Hive Metastore, RustFS) sur la même machine.
- Mesures :
  - **Taille** : somme des fichiers dans le stockage (Iceberg : métadonnées comprises).
  - **Extraction** : lecture par lots dans SQL Server + conversion + écriture des fichiers locaux.
  - **Chargement** : envoi dans le stockage + enregistrement dans le catalogue (Iceberg : + copie dans la table Iceberg).
  - **Requêtes** (Trino, médiane de 3 exécutions) :
    - Q1 : `SELECT count(*)`
    - Q2 : agrégation `GROUP BY status` avec `sum(amount)`
    - Q3 : même agrégation filtrée sur 1 mois
- Pour le CSV, toutes les colonnes sont du texte côté Trino : les requêtes utilisent un `CAST`.
- Le benchmark a été relancé une seconde fois sans autre activité sur la machine, car la première série contenait des valeurs aberrantes (ex. 35 s pour zstd au lieu de 10 s). Les chiffres ci-dessous sont ceux de la seconde série.

## Résultats

| Scénario | Taille | Fichiers | Extraction | Chargement | Q1 count | Q2 agrégation | Q3 filtre 1 mois |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Format** | | | | | | | |
| CSV sans compression | 36,1 Mo | 1 | 16,8 s | 2,7 s | 785 ms | 1 053 ms | 985 ms |
| CSV gzip | 11,2 Mo | 1 | 23,6 s | 0,5 s | 689 ms | 968 ms | 965 ms |
| **Compression (Parquet)** | | | | | | | |
| Parquet sans compression | 17,8 Mo | 1 | 10,0 s | 0,6 s | 317 ms | 775 ms | 1 069 ms |
| Parquet snappy (référence) | 17,3 Mo | 1 | 9,8 s | 0,6 s | 253 ms | 527 ms | 746 ms |
| Parquet gzip | 12,4 Mo | 1 | 12,0 s | 0,6 s | 195 ms | 410 ms | 851 ms |
| Parquet zstd | 13,8 Mo | 1 | 9,8 s | 0,5 s | 185 ms | 393 ms | 563 ms |
| **Partitionnement (Parquet snappy)** | | | | | | | |
| Par jour (`invoice_date`) | 17,1 Mo | **730** | 16,2 s | **20,1 s** | **5 787 ms** | **5 548 ms** | 583 ms |
| Par mois | 16,5 Mo | 25 | 15,8 s | 2,0 s | 370 ms | 536 ms | **246 ms** |
| Par statut (3 valeurs) | 17,1 Mo | 3 | 13,4 s | 0,9 s | 347 ms | 321 ms | 412 ms |
| **Taille des lots (Parquet snappy)** | | | | | | | |
| 1 000 lignes | 20,2 Mo | 1 | 13,3 s | 0,6 s | 197 ms | 649 ms | **6 514 ms** |
| 10 000 lignes | 18,3 Mo | 1 | 10,1 s | 0,4 s | 201 ms | 392 ms | 1 045 ms |
| 100 000 lignes | 16,2 Mo | 1 | 11,2 s | 0,4 s | 125 ms | 347 ms | 384 ms |
| 500 000 lignes | 12,0 Mo | 1 | 17,6 s | 0,5 s | 203 ms | 371 ms | 362 ms |
| **Iceberg (bonus)** | | | | | | | |
| Iceberg (Parquet snappy) | 11,6 Mo | 1 | 9,4 s | 7,5 s | 163 ms | 319 ms | 424 ms |

(Tailles converties depuis les octets mesurés ; valeurs exactes dans la page Performance.)

## Analyse

**CSV vs Parquet.** À compression égale (aucune), le Parquet pèse environ **2 fois moins** que le CSV (17,8 Mo contre 36,1 Mo)
et s'extrait plus vite (10 s contre 17 s) : le CSV est probablement plus lent car il est écrit ligne par ligne en Python, alors que le Parquet
est écrit colonne par colonne par une bibliothèque en C++ (explication non mesurée séparément). Côté requêtes, l'agrégation passe d'environ 1 050 ms (CSV) à 530 ms (Parquet snappy) : Parquet
stocke chaque colonne avec son type et Trino ne lit que `status` et `amount`, alors qu'un CSV doit être lu entièrement
et chaque valeur convertie depuis du texte.

**Compression.** Snappy ne gagne que 3 % sur cette table (17,3 Mo contre 17,8 Mo) : Parquet applique déjà un encodage par
dictionnaire efficace sur `status` et `invoice_date`. Gzip et zstd gagnent 22 à 30 % (12-14 Mo) pour un coût d'extraction
faible ici (+0 à +2 s). Sur le CSV, gzip divise la taille par 3 (36 → 11 Mo) mais coûte cher à l'extraction (23,6 s) car la
compression est faite en Python, et ne rend pas les requêtes plus rapides : le fichier doit être décompressé en entier
et ne peut pas être lu en parallèle.

**Partitionnement.** C'est le résultat le plus important :
- Partitionner **par mois** divise par 3 la requête qui filtre sur un mois (246 ms contre 746 ms sans partition) : Trino
  ne lit que le dossier du mois demandé (*partition pruning*). Le chargement reste rapide (25 fichiers).
- Partitionner **par jour** est contre-productif : 730 fichiers d'environ 24 Ko. Le chargement passe de 0,6 s à **20 s**
  (730 partitions à déclarer dans le catalogue) et les requêtes qui lisent toute la table passent de ~500 ms à **~5,5 s**
  (730 fichiers à lister et à ouvrir sur le stockage objet). Seule Q3 en profite (583 ms), mais moins qu'avec le mois.
- Partitionner par **statut** (3 valeurs) ne change presque rien : aucune de nos requêtes ne filtre sur cette colonne
  sauf pour la regrouper.
- Règle retenue : partitionner sur une colonne utilisée dans les filtres et avec un nombre de valeurs limité (dizaines,
  pas centaines), pour garder des fichiers de plusieurs dizaines de Mo.

**Taille des lots.** Chaque lot devient un *row group* Parquet. Avec des lots de 1 000 lignes, le fichier contient 1 000
row groups : la taille augmente (20,2 Mo contre 16,2 Mo pour 100 000, car l'encodage par dictionnaire est refait pour chaque
groupe) et surtout la requête filtrée devient **17 fois plus lente** (6,5 s contre 0,38 s) car Trino doit lire les
métadonnées de 1 000 groupes. À l'inverse, des lots de 500 000 lignes donnent le fichier le plus petit (12 Mo) mais
l'extraction ralentit (17,6 s contre 11 s), probablement à cause de la mémoire nécessaire pour convertir de gros lots en Python.
**100 000 lignes** est le meilleur compromis sur cette machine.

**Iceberg.** Le chargement est plus long (7,5 s) car les données sont réécrites dans la table Iceberg après l'extraction
(*staging* puis `CREATE TABLE AS SELECT`). La table est ensuite plus compacte (11,6 Mo, métadonnées comprises) : c'est
probablement parce que l'écrivain Parquet de Trino produit des row groups plus gros que ceux de nos lots de 50 000 lignes
(le scénario « 500 000 lignes » va dans le même sens), mais je ne l'ai pas vérifié directement. Les requêtes sont au niveau du meilleur Parquet simple. Iceberg apporte en plus des snapshots
(historique, retour en arrière), l'ajout de lignes sans réécrire les fichiers existants et l'évolution de schéma.

## Limites de ces mesures

- Une seule machine, un seul run par scénario : les requêtes de moins d'une seconde varient d'environ ±30 % d'une
  exécution à l'autre (par exemple Parquet gzip est plus lent que snappy sur Q3 alors qu'il est plus rapide sur Q2).
  Seuls les écarts importants (CSV/Parquet, partitions par jour, lots de 1 000) sont réellement significatifs.
- Les temps incluent les échanges Docker locaux ; sur un vrai stockage S3 distant, la lecture de nombreux petits
  fichiers serait encore plus pénalisante.
- Données fictives, avec peu de valeurs distinctes : les gains de compression seraient différents sur des données réelles.
