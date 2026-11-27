# Journal d'activité : connexions, extractions, suppressions, administration...
from datetime import datetime

from app.core import database


def record(username, action, detail=""):
    conn = database.get_connection()
    conn.execute("INSERT INTO activity (at, username, action, detail) VALUES (?,?,?,?)",
                 (datetime.now().isoformat(timespec="seconds"), username or "?", action, (detail or "")[:500]))
    conn.commit()
    conn.close()


def recent(limit=200, search=None, action=None):
    """search : texte cherché partout ; action : début du nom de l'action (ex : "Connexion")."""
    conditions, params = [], []
    if search:
        conditions.append("(username LIKE ? OR action LIKE ? OR detail LIKE ?)")
        params += ["%" + search + "%"] * 3
    if action:
        conditions.append("action LIKE ?")
        params.append(action + "%")
    sql = "SELECT * FROM activity" + (" WHERE " + " AND ".join(conditions) if conditions else "")
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(limit)
    conn = database.get_connection()
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return [dict(r) for r in rows]
