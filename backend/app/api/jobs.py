# Routes des jobs d'extraction : créer, suivre, lire le résultat et relancer (Parties 2 et 4)
import json
import threading

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import current_user
from app.core import database
from app.schemas import JobIn
from app.services import activity, extractor, selection, sqlserver, trino_client
from app.services.sources import find_source

router = APIRouter(prefix="/storage/jobs", tags=["jobs"])

PARQUET_COMPRESSIONS = ["none", "snappy", "gzip", "zstd"]
CSV_COMPRESSIONS = ["none", "gzip"]


def validate_job(job: JobIn):
    """Vérifie la demande et retourne le dict de paramètres. Lève une erreur 400/404 si invalide."""
    src = find_source(job.source_id)
    if src is None:
        raise HTTPException(404, "Source introuvable : %s" % job.source_id)

    if job.format not in ("parquet", "csv"):
        raise HTTPException(400, "Format non supporté : %s (parquet ou csv)" % job.format)
    allowed = PARQUET_COMPRESSIONS if job.format == "parquet" else CSV_COMPRESSIONS
    if job.compression not in allowed:
        raise HTTPException(400, "Compression '%s' non supportée pour %s (choix : %s)" % (job.compression, job.format, ", ".join(allowed)))
    if not 100 <= job.batch_size <= 1000000:
        raise HTTPException(400, "batch_size doit être entre 100 et 1 000 000")
    if job.partition_granularity not in ("day", "month"):
        raise HTTPException(400, "partition_granularity : day ou month")
    if job.mode not in ("overwrite", "append"):
        raise HTTPException(400, "mode : overwrite ou append")
    if job.mode == "append" and not job.incremental_column:
        raise HTTPException(400, "Le mode ajout (incrémental) nécessite une colonne de suivi : incremental_column")
    if job.table_format not in ("hive", "iceberg"):
        raise HTTPException(400, "table_format : hive ou iceberg")

    try:
        columns = sqlserver.list_columns(src, job.table)
    except Exception as e:
        raise HTTPException(502, "Connexion à la source impossible : %s" % e)
    if not columns:
        raise HTTPException(404, "Table introuvable : %s" % job.table)
    # sélection des données : colonnes choisies + filtres (validés ici pour répondre 400 tout de suite)
    filters = [f.dict() for f in job.filters]
    try:
        selected = selection.select_columns(columns, job.columns)
        selection.build_where(filters, columns)
    except ValueError as e:
        raise HTTPException(400, str(e))
    names = [c["name"] for c in selected]
    for col in job.partition_by + ([job.incremental_column] if job.incremental_column else []):
        if col not in [c["name"] for c in columns]:
            raise HTTPException(400, "Colonne inconnue dans %s : %s" % (job.table, col))
        if col not in names:
            raise HTTPException(400, "La colonne %s (partition ou suivi incrémental) doit faire partie des colonnes extraites" % col)

    params = job.dict()
    params["table"] = next(t["name"] for t in sqlserver.list_tables(src) if t["name"].lower() == job.table.lower())
    params["target_table"] = trino_client.clean_name(job.target_table or job.table)
    return params


def job_to_dict(row):
    data = dict(row)
    data["partition_by"] = json.loads(data["partition_by"] or "[]")
    data["register"] = bool(data["register"])
    data["columns"] = json.loads(data.pop("selected_columns")) if data.get("selected_columns") else None   # None = toutes
    data["filters"] = json.loads(data["filters"] or "[]")
    data.pop("result", None)
    return data


def start_in_background(params):
    """Crée le job puis lance l'extraction dans un thread. Retourne la ligne du job."""
    job_id = extractor.create_job(params)
    threading.Thread(target=extractor.run_job, args=(job_id,), daemon=True).start()
    return extractor.get_job(job_id)


def get_job_or_404(job_id):
    row = extractor.get_job(job_id)
    if row is None:
        raise HTTPException(404, "Job introuvable")
    return row


@router.post("", status_code=202)
def create_job(job: JobIn, user=Depends(current_user)):
    row = start_in_background(validate_job(job))
    activity.record(user["username"], "Extraction lancée", "job %s : %s.%s → %s (%s)" % (
        row["id"], row["source_id"], row["table_name"], row["target_table"], row["format"]))
    return job_to_dict(row)


@router.get("")
def list_jobs(limit: int = 100):
    conn = database.get_connection()
    rows = conn.execute("SELECT * FROM jobs WHERE benchmark_run IS NULL ORDER BY created_at DESC, rowid DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    return [job_to_dict(r) for r in rows]


@router.get("/{job_id}")
def get_job(job_id: str):
    return job_to_dict(get_job_or_404(job_id))


@router.get("/{job_id}/result")
def get_job_result(job_id: str):
    """Statut du traitement + informations sur les données stockées."""
    row = get_job_or_404(job_id)
    out = {"job_id": job_id, "status": row["status"], "phase": row["phase"],
           "progress_rows": row["progress_rows"], "total_rows": row["total_rows"]}
    if row["status"] == "failed":
        out["error"] = row["error"]
    if row["status"] == "completed":
        result = json.loads(row["result"])
        table = row["trino_table"]
        out.update({
            "source_id": row["source_id"], "table": row["table_name"],
            "format": row["format"], "compression": row["compression"],
            "partition_by": json.loads(row["partition_by"]),
            "filters": json.loads(row["filters"] or "[]"),
            "rows": row["rows"], "files_count": row["files"], "size_bytes": row["bytes"],
            "location": row["location"], "trino_table": table,
            "example_query": "SELECT * FROM %s LIMIT 10" % table if table else None,
            "timings_seconds": {"extraction": row["extract_seconds"], "upload": row["upload_seconds"], "catalog": row["register_seconds"]},
            "files": result["files"], "schema": result["schema"],
            "statistics": result["statistics"], "schema_changes": result["schema_changes"],
        })
    return out


@router.post("/{job_id}/retry", status_code=202)
def retry_job(job_id: str, user=Depends(current_user)):
    """Relance un job en échec avec les mêmes paramètres (bonus)."""
    row = get_job_or_404(job_id)
    if row["status"] != "failed":
        raise HTTPException(409, "Seul un job en échec peut être relancé")
    params = {k: row[k] for k in ("source_id", "target_table", "format", "compression", "partition_granularity",
                                  "batch_size", "mode", "incremental_column", "table_format", "register")}
    params["table"] = row["table_name"]
    params["partition_by"] = json.loads(row["partition_by"])
    params["columns"] = json.loads(row["selected_columns"]) if row["selected_columns"] else None
    params["filters"] = json.loads(row["filters"] or "[]")
    params["retry_of"] = job_id
    new_row = start_in_background(params)
    activity.record(user["username"], "Job relancé", "%s → nouveau job %s" % (job_id, new_row["id"]))
    return job_to_dict(new_row)
