# Paramètres de la plateforme, modifiables par un administrateur (table "settings")
import json

from app.core import database

DEFAULTS = {
    "platform_name": "Data Platform",
    "default_format": "parquet",
    "default_compression": "snappy",
    "default_batch_size": 50000,
    "default_table_format": "hive",
    "query_max_rows": 500,
    "session_hours": 8,
}
COMPRESSIONS = {"parquet": ["snappy", "none", "gzip", "zstd"], "csv": ["none", "gzip"]}
BATCH_SIZES = [1000, 10000, 50000, 100000, 500000]


def get_all():
    conn = database.get_connection()
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    conn.close()
    values = dict(DEFAULTS)
    for row in rows:
        if row["key"] in DEFAULTS:
            values[row["key"]] = json.loads(row["value"])
    return values


def get(key):
    return get_all()[key]


def validate(values):
    """Vérifie un jeu complet de paramètres. Lève ValueError avec un message lisible."""
    name = str(values["platform_name"]).strip()
    if not 1 <= len(name) <= 40:
        raise ValueError("Le nom de la plateforme doit faire entre 1 et 40 caractères")
    if values["default_format"] not in COMPRESSIONS:
        raise ValueError("Format par défaut : parquet ou csv")
    if values["default_compression"] not in COMPRESSIONS[values["default_format"]]:
        raise ValueError("Compression '%s' impossible avec le format %s" % (values["default_compression"], values["default_format"]))
    if int(values["default_batch_size"]) not in BATCH_SIZES:
        raise ValueError("Taille de lot par défaut : %s" % ", ".join(map(str, BATCH_SIZES)))
    if values["default_table_format"] not in ("hive", "iceberg"):
        raise ValueError("Type de table par défaut : hive ou iceberg")
    if values["default_table_format"] == "iceberg" and values["default_format"] != "parquet":
        raise ValueError("Une table Iceberg utilise forcément le format Parquet")
    if not 10 <= int(values["query_max_rows"]) <= 5000:
        raise ValueError("Lignes affichées dans la console SQL : entre 10 et 5 000")
    if not 1 <= int(values["session_hours"]) <= 168:
        raise ValueError("Durée de session : entre 1 et 168 heures")


def update(changes):
    """Applique les changements (clés inconnues ignorées) et retourne tous les paramètres."""
    values = get_all()
    for key in DEFAULTS:
        if key in changes and changes[key] is not None:
            values[key] = changes[key]
    for key in ("default_batch_size", "query_max_rows", "session_hours"):
        values[key] = int(values[key])
    values["platform_name"] = str(values["platform_name"]).strip()
    validate(values)
    conn = database.get_connection()
    for key, value in values.items():
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value)))
    conn.commit()
    conn.close()
    return values
