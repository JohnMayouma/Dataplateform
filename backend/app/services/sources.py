# Accès aux sources de données enregistrées (table "sources" de la base SQLite)
import os

from app.core import database


def find_source(source_id):
    """Retourne la source (ligne SQLite) ou None si elle n'existe pas."""
    conn = database.get_connection()
    row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
    conn.close()
    return row


def list_sources():
    conn = database.get_connection()
    rows = conn.execute("SELECT * FROM sources ORDER BY name").fetchall()
    conn.close()
    return rows


def public(row):
    """Version de la source sans le mot de passe, pour l'envoyer au client."""
    data = dict(row)
    data.pop("password")
    return data


def ensure_default_source():
    """Crée la source "sqlserver" (celle du docker-compose) si elle n'existe pas encore."""
    if find_source("sqlserver"):
        return
    conn = database.get_connection()
    conn.execute(
        "INSERT INTO sources (id, name, host, port, database, username, password) VALUES (?,?,?,?,?,?,?)",
        ("sqlserver", "sqlserver", os.getenv("MSSQL_HOST", "sqlserver"), 1433,
         "ERP_PROD", "sa", os.getenv("MSSQL_SA_PASSWORD", "")),
    )
    conn.commit()
    conn.close()
