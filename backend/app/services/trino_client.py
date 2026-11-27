# Fonctions pour parler à Trino (création des tables dans le catalogue + requêtes SQL)
import re
import time
import trino
from app.core import config
from app.services import s3


def connect(catalog="hive"):
    return trino.dbapi.connect(host=config.TRINO_HOST, port=config.TRINO_PORT, user="platform", catalog=catalog)


def run(sql, catalog="hive"):
    """Exécute une requête et retourne (colonnes, lignes)."""
    conn = connect(catalog)
    cur = conn.cursor()
    cur.execute(sql)
    rows = cur.fetchall()
    columns = [d[0] for d in cur.description] if cur.description else []
    conn.close()
    return columns, rows


def timed(sql, catalog="hive"):
    """Retourne le temps d'exécution en millisecondes."""
    start = time.time()
    run(sql, catalog)
    return (time.time() - start) * 1000


def clean_name(name):
    """Nom utilisable comme schéma / table Trino."""
    return re.sub(r"[^a-z0-9_]", "_", name.lower())


def is_ready():
    try:
        run("SELECT 1")
        return True
    except Exception:
        return False


def register_table(schema, table, location, columns, partition_cols, fmt, mode):
    """
    Enregistre le dossier S3 comme table externe dans le catalogue (Hive Metastore).
    columns : liste de (nom, type trino) pour les colonnes stockées dans les fichiers
    partition_cols : liste de (nom, type trino) pour les colonnes de partition (en dernier)
    Retourne la liste des changements de schéma détectés.
    """
    changes = []
    run('CREATE SCHEMA IF NOT EXISTS hive."%s"' % schema)
    full = 'hive."%s"."%s"' % (schema, table)

    exists = False
    try:
        run("DESCRIBE " + full)
        exists = True
    except Exception:
        pass

    if exists and mode == "append":
        # évolution de schéma : on ajoute les nouvelles colonnes à la table existante
        _, rows = run("DESCRIBE " + full)
        existing = {r[0] for r in rows}
        for name, ttype in columns:
            if name not in existing:
                run('ALTER TABLE %s ADD COLUMN "%s" %s' % (full, name, ttype))
                changes.append("Colonne ajoutée : %s %s" % (name, ttype))
    else:
        run("DROP TABLE IF EXISTS " + full)
        all_cols = columns + partition_cols
        col_sql = ", ".join('"%s" %s' % (n, t) for n, t in all_cols)
        props = ["format = '%s'" % fmt.upper(), "external_location = '%s'" % location]
        if fmt == "csv":
            props.append("skip_header_line_count = 1")
        if partition_cols:
            props.append("partitioned_by = ARRAY[%s]" % ", ".join("'%s'" % n for n, _ in partition_cols))
        run("CREATE TABLE %s (%s) WITH (%s)" % (full, col_sql, ", ".join(props)))

    if partition_cols:
        # Trino ne voit pas les nouveaux dossiers de partition tout seul : on les synchronise
        run("CALL hive.system.sync_partition_metadata('%s', '%s', 'FULL')" % (schema, table))
    return changes


def load_iceberg(src_schema, stage, ice_schema, target, col_names, col_types, partitioning, mode):
    """
    Charge les fichiers de la table de transit (hive) dans une table Apache Iceberg gérée par Trino.
    Première fois / overwrite : CREATE TABLE AS SELECT. Sinon : INSERT INTO (+ ajout des nouvelles colonnes).
    Puis on supprime la zone de transit pour ne pas stocker les données deux fois.
    """
    changes = []
    run('CREATE SCHEMA IF NOT EXISTS iceberg."%s"' % ice_schema, "iceberg")
    full = 'iceberg."%s"."%s"' % (ice_schema, target)
    source = 'hive."%s"."%s"' % (src_schema, stage)
    select_cols = ", ".join('"%s"' % c for c in col_names)

    exists = False
    try:
        run("DESCRIBE " + full, "iceberg")
        exists = True
    except Exception:
        pass

    if exists and mode == "append":
        _, rows = run("DESCRIBE " + full, "iceberg")
        existing = {r[0] for r in rows}
        for name, ttype in col_types:
            if name not in existing:
                run('ALTER TABLE %s ADD COLUMN "%s" %s' % (full, name, ttype), "iceberg")
                changes.append("Colonne ajoutée : %s %s" % (name, ttype))
        # on n'insère que les colonnes connues des deux côtés, dans l'ordre de la table Iceberg
        _, rows = run("DESCRIBE " + full, "iceberg")
        cols = ", ".join('"%s"' % r[0] for r in rows if r[0] in col_names)
        run("INSERT INTO %s (%s) SELECT %s FROM %s" % (full, cols, cols, source), "iceberg")
    else:
        run("DROP TABLE IF EXISTS " + full, "iceberg")
        props = ["format = 'PARQUET'", "location = 's3a://datalake/iceberg/%s/%s/'" % (src_schema, target)]
        if partitioning:
            props.append("partitioning = ARRAY[%s]" % ", ".join("'%s'" % p for p in partitioning))
        run("CREATE TABLE %s WITH (%s) AS SELECT %s FROM %s" % (full, ", ".join(props), select_cols, source), "iceberg")

    # nettoyage de la zone de transit
    run("DROP TABLE IF EXISTS " + source)
    s3.delete_prefix("%s/%s/" % (src_schema, stage))
    return changes
