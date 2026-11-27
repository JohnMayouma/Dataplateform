# État des services de la plateforme (page Paramètres) : chaque service est testé et chronométré
import os
import socket
import time

from app.core import config, database
from app.services import s3, trino_client


def _check(name, role, test):
    start = time.time()
    try:
        detail = test() or ""
        status = "ok"
    except Exception as e:
        detail, status = str(e)[:200], "error"
    return {"name": name, "role": role, "status": status, "latency_ms": int((time.time() - start) * 1000), "detail": detail}


def _port_open(host, port):
    socket.create_connection((host, port), timeout=3).close()
    return "%s:%s" % (host, port)


def _sqlite():
    conn = database.get_connection()
    conn.execute("SELECT 1")
    conn.close()
    return database.DB_PATH


def _bucket():
    s3.client().head_bucket(Bucket=config.BUCKET)
    return "bucket %s sur %s" % (config.BUCKET, config.S3_ENDPOINT)


def _trino():
    trino_client.run("SELECT 1")
    return "%s:%s" % (config.TRINO_HOST, config.TRINO_PORT)


def check_services():
    return [
        _check("SQL Server", "Base source", lambda: _port_open(os.getenv("MSSQL_HOST", "sqlserver"), 1433)),
        _check("RustFS (S3)", "Stockage objet", _bucket),
        _check("Hive Metastore", "Catalogue de données", lambda: _port_open(os.getenv("HIVE_METASTORE_HOST", "hive-metastore"), 9083)),
        _check("Trino", "Moteur SQL", _trino),
        _check("SQLite", "Suivi des jobs, comptes, paramètres", _sqlite),
    ]
