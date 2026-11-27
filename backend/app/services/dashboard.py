# Chiffres du tableau de bord (page d'accueil)
from datetime import date, timedelta

from app.core import database
from app.services import s3


def storage_summary():
    """Taille et nombre de fichiers du data lake, par jeu de données (<source>/<table>/), hors benchmark."""
    datasets = {}
    for obj in s3.list_objects(""):
        parts = obj["key"].split("/")
        name = "/".join(parts[:3]) if parts[0] == "iceberg" else "/".join(parts[:2])
        # on ignore le benchmark, les zones de transit Iceberg et les dossiers techniques du metastore
        if "bench_" in name or name.endswith("_staging") or parts[0] == "warehouse" or len(parts) < 3:
            continue
        entry = datasets.setdefault(name, {"name": name, "files": 0, "bytes": 0})
        entry["files"] += 1
        entry["bytes"] += obj["size"]
    items = sorted((d for d in datasets.values() if d["bytes"] > 0), key=lambda d: d["bytes"], reverse=True)
    return {"datasets": len(items), "files": sum(d["files"] for d in items),
            "bytes": sum(d["bytes"] for d in items), "largest": items[:5]}


def summary():
    conn = database.get_connection()
    sources = conn.execute("SELECT status, COUNT(*) AS n FROM sources GROUP BY status").fetchall()
    jobs = conn.execute("SELECT status, COUNT(*) AS n FROM jobs WHERE benchmark_run IS NULL GROUP BY status").fetchall()
    rows_done = conn.execute("SELECT COALESCE(SUM(rows), 0) FROM jobs WHERE benchmark_run IS NULL AND status = 'completed'").fetchone()[0]
    recent = conn.execute("SELECT id, source_id, table_name, target_table, status, rows, bytes, created_at, finished_at "
                          "FROM jobs WHERE benchmark_run IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 6").fetchall()
    first_day = (date.today() - timedelta(days=13)).isoformat()
    per_day = conn.execute("SELECT substr(created_at, 1, 10) AS day, status, COUNT(*) AS n FROM jobs "
                           "WHERE benchmark_run IS NULL AND created_at >= ? GROUP BY day, status", (first_day,)).fetchall()
    users = conn.execute("SELECT COUNT(*) FROM users WHERE active = 1").fetchone()[0]
    conn.close()

    by_status = {r["status"]: r["n"] for r in jobs}
    finished = by_status.get("completed", 0) + by_status.get("failed", 0)
    days = [(date.today() - timedelta(days=13 - i)).isoformat() for i in range(14)]
    activity = {d: {"day": d, "completed": 0, "failed": 0} for d in days}
    for r in per_day:
        if r["day"] in activity and r["status"] in ("completed", "failed"):
            activity[r["day"]][r["status"]] = r["n"]

    try:
        storage = storage_summary()
    except Exception as e:
        storage = {"error": str(e)[:200], "datasets": 0, "files": 0, "bytes": 0, "largest": []}
    source_status = {r["status"]: r["n"] for r in sources}
    return {
        "sources": {"total": sum(source_status.values()), "connected": source_status.get("connected", 0),
                    "failed": source_status.get("failed", 0)},
        "jobs": {"total": sum(by_status.values()), "completed": by_status.get("completed", 0),
                 "failed": by_status.get("failed", 0),
                 "running": by_status.get("running", 0) + by_status.get("pending", 0),
                 "success_rate": round(100 * by_status.get("completed", 0) / finished) if finished else None,
                 "rows_extracted": rows_done},
        "storage": storage,
        "users": users,
        "recent_jobs": [dict(r) for r in recent],
        "activity": [activity[d] for d in days],
    }
