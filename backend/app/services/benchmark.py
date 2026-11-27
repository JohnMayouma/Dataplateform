# Partie 5 : moteur de comparaison des stratégies de stockage (format, compression, partitionnement, taille de lot)
import json
import statistics
import threading
import uuid
from datetime import date, timedelta

from app.core import database
from app.services import extractor, s3, sqlserver, trino_client

lock = threading.Lock()   # un seul benchmark à la fois

# Chaque scénario = une extraction de la table Invoice avec des paramètres différents.
# (nom, famille, description, paramètres)
SCENARIOS = [
    ("csv_brut",        "Format",           "CSV sans compression",              dict(format="csv", compression="none")),
    ("csv_gzip",        "Format",           "CSV compressé (gzip)",              dict(format="csv", compression="gzip")),
    ("parquet_none",    "Compression",      "Parquet sans compression",          dict(format="parquet", compression="none")),
    ("parquet_snappy",  "Compression",      "Parquet + snappy (référence)",      dict(format="parquet", compression="snappy")),
    ("parquet_gzip",    "Compression",      "Parquet + gzip",                    dict(format="parquet", compression="gzip")),
    ("parquet_zstd",    "Compression",      "Parquet + zstd",                    dict(format="parquet", compression="zstd")),
    ("part_jour",       "Partitionnement",  "Partitionné par jour (invoice_date)", dict(format="parquet", compression="snappy", partition_by=["invoice_date"])),
    ("part_mois",       "Partitionnement",  "Partitionné par mois (invoice_date)", dict(format="parquet", compression="snappy", partition_by=["invoice_date"], partition_granularity="month")),
    ("part_status",     "Partitionnement",  "Partitionné par status (3 valeurs)", dict(format="parquet", compression="snappy", partition_by=["status"])),
    ("lot_1000",        "Taille de lot",    "Lots de 1 000 lignes",              dict(format="parquet", compression="snappy", batch_size=1000)),
    ("lot_10000",       "Taille de lot",    "Lots de 10 000 lignes",             dict(format="parquet", compression="snappy", batch_size=10000)),
    ("lot_100000",      "Taille de lot",    "Lots de 100 000 lignes",            dict(format="parquet", compression="snappy", batch_size=100000)),
    ("lot_500000",      "Taille de lot",    "Lots de 500 000 lignes",            dict(format="parquet", compression="snappy", batch_size=500000)),
    ("iceberg_snappy",  "Iceberg (bonus)",  "Table Iceberg (Parquet + snappy)",  dict(format="parquet", compression="snappy", table_format="iceberg")),
]


def queries_for(table, params, month_start, month_end):
    """3 requêtes de test. Pour le CSV tout est en texte, donc on convertit avec CAST."""
    is_csv = params["format"] == "csv"
    amount = "CAST(amount AS DECIMAL(12,2))" if is_csv else "amount"
    if params.get("partition_granularity") == "month" and params.get("partition_by"):
        where = "invoice_date_month = '%s'" % month_start.strftime("%Y-%m")   # filtre sur la colonne de partition
    elif is_csv:
        where = "invoice_date >= '%s' AND invoice_date < '%s'" % (month_start, month_end)
    else:
        where = "invoice_date >= DATE '%s' AND invoice_date < DATE '%s'" % (month_start, month_end)
    return [
        ("q1_ms", "SELECT count(*) FROM %s" % table),
        ("q2_ms", "SELECT status, count(*), sum(%s) FROM %s GROUP BY status" % (amount, table)),
        ("q3_ms", "SELECT count(*), sum(%s) FROM %s WHERE %s" % (amount, table, where)),
    ]


def pick_month(src, table):
    """Choisit un mois au milieu de la période couverte par les données."""
    conn = sqlserver.open_connection(src)
    cur = conn.cursor()
    cur.execute("SELECT MIN(invoice_date), MAX(invoice_date) FROM [%s]" % table)
    lo, hi = cur.fetchone()
    conn.close()
    mid = lo + (hi - lo) / 2
    start = date(mid.year, mid.month, 1)
    end = (start + timedelta(days=32)).replace(day=1)
    return start, end


def drop_bench_tables():
    for catalog in ("hive", "iceberg"):
        try:
            op = "LIKE" if catalog == "iceberg" else "NOT LIKE"
            sql = ("SELECT table_schema, table_name FROM " + catalog + ".information_schema.tables "
                   "WHERE table_name LIKE 'bench\\_%' ESCAPE '\\' "
                   "AND table_schema " + op + " '%\\_iceberg' ESCAPE '\\'")
            _, rows = trino_client.run(sql, catalog)
        except Exception:
            continue
        for schema, table in rows:
            trino_client.run('DROP TABLE IF EXISTS %s."%s"."%s"' % (catalog, schema, table), catalog)
    s3.delete_prefix("sqlserver/bench_")
    s3.delete_prefix("iceberg/sqlserver/bench_")


def run_benchmark(run_id, body):
    src = extractor.sqlserver_source(body.source_id)
    month_start, month_end = pick_month(src, body.table)
    chosen = [s for s in SCENARIOS if body.scenarios is None or s[0] in body.scenarios]
    with lock:
        try:
            drop_bench_tables()
        except Exception as e:
            print("nettoyage bench :", e)
        for name, family, description, extra in chosen:
            params = dict(source_id=body.source_id, table=body.table, format="parquet", partition_by=[], compression="snappy",
                          batch_size=50000, partition_granularity="day", mode="overwrite", incremental_column=None,
                          table_format="hive", register=True, target_table="bench_" + name, benchmark_run=run_id)
            params.update(extra)
            row_id = save_result(run_id, name, family, description, params, status="running")
            try:
                job_id = extractor.create_job(params)
                extractor.run_job(job_id)
                job = extractor.get_job(job_id)
                if job["status"] != "completed":
                    raise Exception(job["error"])
                result = dict(status="completed", size_bytes=job["bytes"], files=job["files"], rows=job["rows"],
                              extract_seconds=job["extract_seconds"],
                              load_seconds=round((job["upload_seconds"] or 0) + (job["register_seconds"] or 0), 3))
                table = job["trino_table"]
                catalog = table.split(".")[0]
                if params["table_format"] == "iceberg":
                    result["size_bytes"] = iceberg_size(job["target_table"])
                for key, sql in queries_for(table, params, month_start, month_end):
                    times = [trino_client.timed(sql, catalog) for _ in range(body.repeats)]
                    result[key] = round(statistics.median(times), 1)
                update_result(row_id, **result)
            except Exception as e:
                update_result(row_id, status="failed", error=str(e)[:500])


def iceberg_size(target):
    return sum(o["size"] for o in s3.list_objects("iceberg/sqlserver/%s/" % target))


def save_result(run_id, name, family, description, params, status):
    conn = database.get_connection()
    cur = conn.execute("INSERT INTO benchmarks (run_id, scenario, family, description, params, status, created_at) VALUES (?,?,?,?,?,?,?)",
                       (run_id, name, family, description, json.dumps({k: v for k, v in params.items() if k in ("format", "compression", "partition_by", "batch_size", "partition_granularity", "table_format")}),
                        status, extractor.now()))
    conn.commit()
    row_id = cur.lastrowid
    conn.close()
    return row_id


def update_result(row_id, **fields):
    conn = database.get_connection()
    conn.execute("UPDATE benchmarks SET %s WHERE id = ?" % ", ".join("%s = ?" % k for k in fields), list(fields.values()) + [row_id])
    conn.commit()
    conn.close()


def is_running():
    return lock.locked()


def unknown_scenarios(names):
    known = [s[0] for s in SCENARIOS]
    return [n for n in names or [] if n not in known]


def start_in_background(body):
    """Lance le benchmark dans un thread et retourne son identifiant."""
    run_id = uuid.uuid4().hex[:8]
    threading.Thread(target=run_benchmark, args=(run_id, body), daemon=True).start()
    return run_id


def latest_results():
    """Résultats du dernier benchmark lancé."""
    conn = database.get_connection()
    last = conn.execute("SELECT run_id FROM benchmarks ORDER BY id DESC LIMIT 1").fetchone()
    if last is None:
        conn.close()
        return {"run_id": None, "running": is_running(), "results": []}
    rows = conn.execute("SELECT * FROM benchmarks WHERE run_id = ? ORDER BY id", (last["run_id"],)).fetchall()
    conn.close()
    results = []
    for row in rows:
        result = dict(row)
        result["params"] = json.loads(result["params"])
        results.append(result)
    return {"run_id": last["run_id"], "running": is_running(), "results": results}
