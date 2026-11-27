# Extraction d'une table SQL Server par lots -> fichiers Parquet / CSV -> stockage S3 -> catalogue Trino
import csv
import gzip
import json
import os
import shutil
import tempfile
import time
import traceback
import uuid
from datetime import datetime
from urllib.parse import quote

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from app.core import database
from app.services import s3, selection, sqlserver, trino_client
from app.core.config import BUCKET
from app.services.sqlserver import quote_name as q
from app.services.typemap import convert_type, is_date_type

DEFAULT_PARTITION = "__HIVE_DEFAULT_PARTITION__"


# ---------- gestion des jobs dans SQLite ----------

def now():
    return datetime.now().isoformat(timespec="seconds")


def update_job(job_id, **fields):
    conn = database.get_connection()
    sets = ", ".join("%s = ?" % k for k in fields)
    conn.execute("UPDATE jobs SET %s WHERE id = ?" % sets, list(fields.values()) + [job_id])
    conn.commit()
    conn.close()


def get_job(job_id):
    conn = database.get_connection()
    row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    conn.close()
    return row


def create_job(params):
    """Insère un job 'pending' et retourne son id. params = dict déjà validé."""
    job_id = uuid.uuid4().hex[:8]
    conn = database.get_connection()
    conn.execute("""
        INSERT INTO jobs (id, source_id, table_name, target_table, format, compression, partition_by,
                          partition_granularity, batch_size, mode, incremental_column, table_format,
                          register, status, phase, retry_of, benchmark_run, created_at,
                          selected_columns, filters)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (job_id, params["source_id"], params["table"], params["target_table"], params["format"],
         params["compression"], json.dumps(params["partition_by"]), params["partition_granularity"],
         params["batch_size"], params["mode"], params["incremental_column"], params["table_format"],
         int(params["register"]), "pending", "En attente", params.get("retry_of"),
         params.get("benchmark_run"), now(),
         json.dumps(params["columns"]) if params.get("columns") else None,
         json.dumps(params.get("filters") or [])))
    conn.commit()
    conn.close()
    return job_id


# ---------- petits outils ----------

def partition_value(value, granularity, is_date):
    """Valeur texte utilisée dans le nom du dossier de partition."""
    if value is None:
        return DEFAULT_PARTITION
    if is_date:
        if granularity == "month":
            return value.strftime("%Y-%m")
        return value.strftime("%Y-%m-%d")
    return quote(str(value), safe="")


def to_python(value, arrow_type):
    """Convertit les valeurs bizarres de pymssql (UUID...) pour pyarrow."""
    if value is not None and pa.types.is_string(arrow_type) and not isinstance(value, str):
        return str(value)
    return value


class ColumnStats:
    """Statistiques simples calculées pendant l'extraction (bonus : statistiques sur les données)."""

    def __init__(self, columns):
        self.stats = {c["name"]: {"nulls": 0, "min": None, "max": None} for c in columns}

    def update(self, name, array):
        s = self.stats[name]
        s["nulls"] += array.null_count
        if array.null_count == len(array):
            return
        if pa.types.is_string(array.type) or pa.types.is_boolean(array.type):
            return
        try:
            mm = pc.min_max(array)
            lo, hi = mm["min"].as_py(), mm["max"].as_py()
            if s["min"] is None or lo < s["min"]:
                s["min"] = lo
            if s["max"] is None or hi > s["max"]:
                s["max"] = hi
        except Exception:
            pass

    def as_dict(self):
        return {k: {"nulls": v["nulls"],
                    "min": None if v["min"] is None else str(v["min"]),
                    "max": None if v["max"] is None else str(v["max"])} for k, v in self.stats.items()}


# ---------- écriture des fichiers (un "writer" par fichier) ----------

class FileWriter:
    """Écrit un fichier local (parquet ou csv) puis l'envoie sur S3 quand on le ferme."""

    def __init__(self, fmt, compression, schema, local_dir, s3_key):
        self.fmt, self.s3_key, self.rows = fmt, s3_key, 0
        self.local_path = os.path.join(local_dir, uuid.uuid4().hex)
        self.schema = schema
        if fmt == "parquet":
            self.writer = pq.ParquetWriter(self.local_path, schema, compression=compression or "none")
        else:
            if compression == "gzip":
                self.handle = gzip.open(self.local_path, "wt", newline="", encoding="utf-8")
            else:
                self.handle = open(self.local_path, "w", newline="", encoding="utf-8")
            self.writer = csv.writer(self.handle)
            self.writer.writerow(schema.names)   # ligne d'en-tête

    def write(self, table):
        """table : pyarrow Table dont les colonnes correspondent au schéma du fichier."""
        if self.fmt == "parquet":
            self.writer.write_table(table)   # chaque lot devient un row group
        else:
            for row in zip(*[col.to_pylist() for col in table.columns]):
                self.writer.writerow(["" if v is None else v for v in row])
        self.rows += table.num_rows

    def close_and_upload(self):
        """Retourne (taille du fichier, secondes d'upload)."""
        if self.fmt == "parquet":
            self.writer.close()
        else:
            self.handle.close()
        size = os.path.getsize(self.local_path)
        start = time.time()
        s3.upload_file(self.local_path, self.s3_key)
        elapsed = time.time() - start
        os.remove(self.local_path)
        return size, elapsed


# ---------- le job complet ----------

def run_job(job_id):
    """Exécute un job du début à la fin. Met à jour le statut dans SQLite."""
    job = get_job(job_id)
    tmp_dir = tempfile.mkdtemp(prefix="extract_")
    update_job(job_id, status="running", phase="Lecture du schéma", started_at=now())
    try:
        _run(job, tmp_dir)
    except Exception as e:
        traceback.print_exc()
        update_job(job_id, status="failed", phase="Erreur", error=str(e)[:1000], finished_at=now())
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def _run(job, tmp_dir):
    job_id = job["id"]
    fmt, compression = job["format"], job["compression"]
    batch_size = job["batch_size"]
    partition_by = json.loads(job["partition_by"])
    granularity = job["partition_granularity"]
    target = trino_client.clean_name(job["target_table"])
    schema_name = trino_client.clean_name(job["source_id"])
    iceberg = job["table_format"] == "iceberg"
    # Pour Iceberg, les fichiers Parquet vont d'abord dans une table "staging" (zone de transit)
    stage = target + "_staging" if iceberg else target

    conn_info = sqlserver_source(job["source_id"])
    all_columns = sqlserver.list_columns(conn_info, job["table_name"])
    if not all_columns:
        raise Exception("Table introuvable : %s" % job["table_name"])
    # sélection des données : colonnes choisies (toutes par défaut) et filtres sur les lignes
    columns = selection.select_columns(all_columns, json.loads(job["selected_columns"] or "[]"))
    filters = json.loads(job["filters"] or "[]")
    by_name = {c["name"]: c for c in columns}
    for col in partition_by:
        if col not in by_name:
            raise Exception("Colonne de partition absente des colonnes extraites : %s" % col)

    # --- types : fichier (arrow) et catalogue (trino) ---
    arrow_types = {c["name"]: convert_type(c)[0] for c in columns}
    trino_types = {c["name"]: convert_type(c)[1] for c in columns}
    # colonnes de partition : (nom dans le catalogue, colonne source, est une date ?)
    parts = []
    for col in partition_by:
        d = is_date_type(by_name[col])
        name = col + "_month" if (d and granularity == "month") else col
        parts.append({"name": name, "source": col, "is_date": d, "type": "VARCHAR" if (d and granularity == "month") or fmt == "csv" else trino_types[col]})
    # une colonne de partition "brute" n'est pas stockée dans les fichiers (style Hive)
    raw_parts = [p["source"] for p in parts if p["name"] == p["source"]]
    file_cols = [c for c in columns if c["name"] not in raw_parts]
    file_schema = pa.schema([(c["name"], arrow_types[c["name"]] if fmt == "parquet" else pa.string()) for c in file_cols])

    # --- requête SQL ---
    conditions, params = selection.build_where(filters, all_columns)
    watermark = None
    if job["incremental_column"]:
        wcol = job["incremental_column"]
        if wcol not in by_name:
            raise Exception("Colonne incrémentale absente des colonnes extraites : %s" % wcol)
        watermark = get_watermark(job["source_id"], target)
        if watermark is not None and job["mode"] == "append":
            conditions.append("%s > %%s" % q(wcol))
            params.append(watermark)
    where, params = selection.where_clause(conditions), tuple(params)
    order = ""
    if parts:
        order = " ORDER BY " + ", ".join(q(p["source"]) for p in parts)   # lignes triées -> 1 fichier ouvert à la fois
    select = "SELECT %s FROM %s%s%s" % (", ".join(q(c["name"]) for c in columns), q(job["table_name"]), where, order)

    # --- nombre de lignes à lire (pour la barre de progression) ---
    c = sqlserver.open_connection(conn_info)
    cur = c.cursor()
    cur.execute("SELECT COUNT(*) FROM %s%s" % (q(job["table_name"]), where), params)
    total = cur.fetchone()[0]
    update_job(job_id, total_rows=total, phase="Extraction")

    # --- dossier de destination : <source>/<table>/ ---
    prefix = "%s/%s/" % (schema_name, stage)
    if job["mode"] == "overwrite" or iceberg:
        s3.delete_prefix(prefix)

    # --- boucle principale : lecture par lots ---
    ext = ".parquet" if fmt == "parquet" else (".csv.gz" if compression == "gzip" else ".csv")
    stats = ColumnStats(columns)
    written_files = []          # (clé s3, taille, nb lignes)
    upload_time = 0.0
    total_read = 0
    max_watermark = None        # plus grande valeur lue pendant ce job
    current_key, writer = None, None
    start = time.time()

    cur = c.cursor()
    cur.execute(select, params)
    names = [c_["name"] for c_ in columns]
    while True:
        rows = cur.fetchmany(batch_size)    # <- on ne charge jamais toute la table en mémoire
        if not rows:
            break
        # conversion du lot en colonnes arrow
        cols_data = list(zip(*rows))
        arrays = {}
        for i, name in enumerate(names):
            values = [to_python(v, arrow_types[name]) for v in cols_data[i]] if pa.types.is_string(arrow_types[name]) else list(cols_data[i])
            arrays[name] = pa.array(values, type=arrow_types[name])
            stats.update(name, arrays[name])
        total_read += len(rows)

        if job["incremental_column"]:
            m = arrays[job["incremental_column"]]
            if m.null_count < len(m):
                biggest = pc.max(m).as_py()
                if max_watermark is None or biggest > max_watermark:
                    max_watermark = biggest

        # découpage du lot par partition (les lignes sont triées, donc par "séquences")
        if parts:
            keys = []
            for i in range(len(rows)):
                keys.append("/".join("%s=%s" % (p["name"], partition_value(cols_data[names.index(p["source"])][i], granularity, p["is_date"])) for p in parts))
        else:
            keys = [""] * len(rows)

        begin = 0
        while begin < len(rows):
            end = begin
            while end < len(rows) and keys[end] == keys[begin]:
                end += 1
            if keys[begin] != current_key or writer is None:
                if writer is not None:
                    size, sec = writer.close_and_upload()
                    upload_time += sec
                    written_files.append((writer.s3_key, size, writer.rows))
                current_key = keys[begin]
                file_name = "part-%s-%04d%s" % (job_id, len(written_files), ext)
                key = prefix + (current_key + "/" if current_key else "") + file_name
                writer = FileWriter(fmt, compression, file_schema, tmp_dir, key)
            chunk = pa.table({n: arrays[n].slice(begin, end - begin) for n in file_schema.names})
            if fmt == "csv":
                chunk = pa.table({n: chunk[n].cast(pa.string()) for n in file_schema.names})
            writer.write(chunk)
            begin = end

        update_job(job_id, progress_rows=total_read)

    if writer is not None:
        size, sec = writer.close_and_upload()
        upload_time += sec
        written_files.append((writer.s3_key, size, writer.rows))
    c.close()
    extract_time = time.time() - start - upload_time

    total_bytes = sum(f[1] for f in written_files)
    update_job(job_id, rows=total_read, files=len(written_files), bytes=total_bytes,
               extract_seconds=round(extract_time, 3), upload_seconds=round(upload_time, 3),
               phase="Enregistrement dans le catalogue")

    # --- enregistrement dans le catalogue Trino ---
    location = "s3a://%s/%s" % (BUCKET, prefix)
    trino_name = "hive.%s.%s" % (schema_name, target)
    changes = []
    register_time = 0.0
    if job["register"]:
        start = time.time()
        if fmt == "csv":
            cat_cols = [(c_["name"], "VARCHAR") for c_ in file_cols]
        else:
            cat_cols = [(c_["name"], trino_types[c_["name"]]) for c_ in file_cols]
        part_cols = [(p["name"], p["type"]) for p in parts]
        stage_mode = "overwrite" if iceberg else job["mode"]
        changes = trino_client.register_table(schema_name, stage, location, cat_cols, part_cols, fmt, stage_mode)
        if iceberg:
            ice_schema = schema_name + "_iceberg"
            ice_cols = [c_["name"] for c_ in columns]
            ice_part = []
            for p in parts:
                if p["is_date"]:
                    ice_part.append("%s(%s)" % ("month" if granularity == "month" else "day", p["source"]))
                else:
                    ice_part.append(p["source"])
            changes = trino_client.load_iceberg(schema_name, stage, ice_schema, target, ice_cols,
                                                [(c_["name"], trino_types[c_["name"]]) for c_ in columns],
                                                ice_part, job["mode"])
            trino_name = "iceberg.%s.%s" % (ice_schema, target)
            location = "s3a://%s/iceberg/%s/%s/" % (BUCKET, ice_schema.replace("_iceberg", ""), target)
        register_time = time.time() - start

    if job["incremental_column"] and max_watermark is not None:
        save_watermark(job["source_id"], target, job["incremental_column"], str(max_watermark))

    result = {
        "location": location,
        "files": [{"path": "s3a://%s/%s" % (BUCKET, f[0]), "size_bytes": f[1], "rows": f[2]} for f in written_files[:100]],
        "files_total": len(written_files),
        "schema": [{"name": c_["name"], "source_type": c_["type"], "trino_type": trino_types[c_["name"]] if fmt == "parquet" else "VARCHAR"} for c_ in columns],
        "partitions": [p["name"] for p in parts],
        "statistics": stats.as_dict(),
        "schema_changes": changes,
        "watermark": str(max_watermark) if max_watermark is not None else watermark,
    }
    update_job(job_id, status="completed", phase="Terminé", location=location,
               trino_table=trino_name if job["register"] else None,
               register_seconds=round(register_time, 3), result=json.dumps(result), finished_at=now())


# ---------- sources et watermarks ----------

def sqlserver_source(source_id):
    conn = database.get_connection()
    row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
    conn.close()
    if row is None:
        raise Exception("Source introuvable : %s" % source_id)
    return row


def get_watermark(source_id, target):
    conn = database.get_connection()
    row = conn.execute("SELECT last_value FROM watermarks WHERE source_id = ? AND target_table = ?", (source_id, target)).fetchone()
    conn.close()
    return row["last_value"] if row else None


def save_watermark(source_id, target, column, value):
    conn = database.get_connection()
    conn.execute("INSERT OR REPLACE INTO watermarks VALUES (?,?,?,?)", (source_id, target, column, value))
    conn.commit()
    conn.close()
