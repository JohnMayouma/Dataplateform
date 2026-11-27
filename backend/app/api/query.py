# Route de la console SQL : exécute une requête de lecture sur Trino
import time

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import current_user
from app.schemas import QueryIn
from app.services import activity, settings, trino_client

router = APIRouter(tags=["query"])

READ_ONLY_STATEMENTS = ("select", "with", "show", "describe", "explain")


@router.post("/query")
def run_query(body: QueryIn, user=Depends(current_user)):
    sql = body.sql.strip().rstrip(";")
    first_word = sql.split(None, 1)[0].lower() if sql else ""
    if first_word not in READ_ONLY_STATEMENTS:
        raise HTTPException(400, "Seules les requêtes de lecture sont autorisées (SELECT, SHOW, DESCRIBE, EXPLAIN)")
    if ";" in sql:
        raise HTTPException(400, "Une seule requête à la fois")
    if body.catalog not in ("hive", "iceberg"):
        raise HTTPException(400, "Catalogue inconnu")

    max_rows = settings.get("query_max_rows")   # réglable dans la page Paramètres
    activity.record(user["username"], "Requête SQL", sql[:200])
    start = time.time()
    try:
        columns, rows = trino_client.run(sql, body.catalog)
    except Exception as e:
        raise HTTPException(400, str(getattr(e, "message", e)))
    return {
        "columns": columns,
        "rows": [[None if v is None else str(v) for v in row] for row in rows[:max_rows]],
        "row_count": len(rows),
        "truncated": len(rows) > max_rows,
        "max_rows": max_rows,
        "elapsed_ms": int((time.time() - start) * 1000),
    }
