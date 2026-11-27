# Routes du catalogue : tables enregistrées dans Trino (Hive + Iceberg), détail et suppression (Partie 3)
import json

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import require_admin
from app.core import database
from app.services import activity, s3, trino_client

router = APIRouter(prefix="/storage/tables", tags=["catalog"])


def s3_prefix(catalog, schema, table):
    """Dossier du stockage où se trouvent les fichiers de la table."""
    if catalog == "iceberg":
        return "iceberg/%s/%s/" % (schema.replace("_iceberg", ""), table)
    return "%s/%s/" % (schema, table)


def check_catalog(catalog):
    if catalog not in ("hive", "iceberg"):
        raise HTTPException(404, "Catalogue inconnu")


def last_completed_job(conn, full_name, columns="*"):
    """Dernier job terminé qui a alimenté cette table (ou None)."""
    return conn.execute(
        "SELECT " + columns + " FROM jobs WHERE status = 'completed' AND trino_table = ? ORDER BY finished_at DESC, rowid DESC LIMIT 1",
        (full_name,)).fetchone()


@router.get("")
def list_tables():
    """Tables enregistrées dans le catalogue Trino (Hive + Iceberg), avec les infos du dernier job."""
    out = []
    conn = database.get_connection()
    for catalog in ("hive", "iceberg"):
        # les deux catalogues partagent le même metastore : les schémas "xxx_iceberg" sont à Iceberg
        op = "LIKE" if catalog == "iceberg" else "NOT LIKE"
        sql = ("SELECT table_schema, table_name FROM " + catalog + ".information_schema.tables "
               "WHERE table_schema <> 'information_schema' "
               "AND table_schema " + op + " '%\\_iceberg' ESCAPE '\\' "
               "AND table_name NOT LIKE 'bench\\_%' ESCAPE '\\' "
               "AND table_name NOT LIKE '%\\_staging' ESCAPE '\\' ORDER BY 1, 2")
        try:
            _, rows = trino_client.run(sql, catalog)
        except Exception as e:
            if catalog == "hive":
                raise HTTPException(503, "Trino indisponible : %s" % e)
            continue
        for schema, table in rows:
            full = "%s.%s.%s" % (catalog, schema, table)
            job = last_completed_job(conn, full)
            objs = s3.list_objects(s3_prefix(catalog, schema, table))
            out.append({
                "catalog": catalog, "schema": schema, "table": table, "full_name": full,
                "format": ("iceberg/" if catalog == "iceberg" else "") + (job["format"] if job else "?"),
                "compression": job["compression"] if job else None,
                "partition_by": json.loads(job["partition_by"]) if job else [],
                "files": len(objs), "size_bytes": sum(o["size"] for o in objs),
                "rows": job["rows"] if job else None,
                "last_job": job["id"] if job else None, "updated_at": job["finished_at"] if job else None,
            })
    conn.close()
    return out


@router.get("/{catalog}/{schema}/{table}")
def table_detail(catalog: str, schema: str, table: str):
    check_catalog(catalog)
    full = '%s."%s"."%s"' % (catalog, schema, table)
    try:
        _, cols = trino_client.run("DESCRIBE " + full, catalog)
        count = trino_client.run("SELECT count(*) FROM " + full, catalog)[1][0][0]
        sample_cols, sample = trino_client.run("SELECT * FROM %s LIMIT 10" % full, catalog)
    except Exception as e:
        raise HTTPException(404, "Table introuvable ou illisible : %s" % e)

    partitions, partitions_total = [], 0
    try:
        partitions_total = trino_client.run('SELECT count(*) FROM %s."%s"."%s$partitions"' % (catalog, schema, table), catalog)[1][0][0]
        _, prows = trino_client.run('SELECT * FROM %s."%s"."%s$partitions" LIMIT 50' % (catalog, schema, table), catalog)
        partitions = [list(map(str, r)) for r in prows]
    except Exception:
        pass   # table non partitionnée : pas de table "$partitions"

    snapshots = []
    if catalog == "iceberg":
        try:
            _, srows = trino_client.run('SELECT snapshot_id, committed_at, operation FROM %s."%s"."%s$snapshots" ORDER BY committed_at DESC' % (catalog, schema, table), catalog)
            snapshots = [list(map(str, r)) for r in srows]
        except Exception:
            pass

    objs = s3.list_objects(s3_prefix(catalog, schema, table))
    conn = database.get_connection()
    job = last_completed_job(conn, "%s.%s.%s" % (catalog, schema, table), columns="result")
    conn.close()
    return {
        "name": "%s.%s.%s" % (catalog, schema, table), "row_count": count,
        "columns": [{"name": c[0], "type": c[1], "extra": c[2]} for c in cols],
        "partitions": partitions, "partitions_total": partitions_total, "snapshots": snapshots,
        "files": objs[:100], "files_total": len(objs), "size_bytes": sum(o["size"] for o in objs),
        "statistics": json.loads(job["result"])["statistics"] if job else None,
        "sample": {"columns": sample_cols, "rows": [[None if v is None else str(v) for v in r] for r in sample]},
    }


@router.delete("/{catalog}/{schema}/{table}")
def delete_table(catalog: str, schema: str, table: str, admin=Depends(require_admin)):
    """Supprime la table du catalogue ET ses fichiers dans le stockage."""
    check_catalog(catalog)
    try:
        trino_client.run('DROP TABLE IF EXISTS %s."%s"."%s"' % (catalog, schema, table), catalog)
    except Exception as e:
        raise HTTPException(400, str(getattr(e, "message", e)))
    deleted = s3.delete_prefix(s3_prefix(catalog, schema, table))
    conn = database.get_connection()
    conn.execute("DELETE FROM watermarks WHERE source_id = ? AND target_table = ?", (schema.replace("_iceberg", ""), table))
    conn.commit()
    conn.close()
    activity.record(admin["username"], "Table supprimée", "%s.%s.%s (%d fichiers)" % (catalog, schema, table, deleted))
    return {"deleted_files": deleted}
