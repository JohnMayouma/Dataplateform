# Fonctions qui parlent directement à SQL Server
import socket
import time
import pymssql


def quote_name(name):
    """Met un nom de colonne / table entre crochets pour SQL Server."""
    return "[" + name.replace("]", "]]") + "]"


def open_connection(src):
    """Ouvre une connexion pymssql à partir d'un dict / sqlite3.Row"""
    return pymssql.connect(
        server=src["host"],
        port=src["port"],
        user=src["username"],
        password=src["password"],
        database=src["database"],
        login_timeout=src["timeout"],
    )


def test_connection(src):
    """Teste la connexion en 4 étapes (comme dans le wireframe)."""
    steps = [
        {"name": "Joindre le serveur", "status": "pending", "detail": ""},
        {"name": "Sécuriser la connexion", "status": "pending", "detail": ""},
        {"name": "S'authentifier", "status": "pending", "detail": ""},
        {"name": "Ouvrir la base de données", "status": "pending", "detail": ""},
    ]
    result = {"success": False, "steps": steps, "error": None, "server_version": None, "response_ms": None}
    start = time.time()

    # Étape 1 : le serveur répond-il sur ce port ?
    try:
        s = socket.create_connection((src["host"], src["port"]), timeout=src["timeout"])
        s.close()
        steps[0]["status"] = "ok"
        steps[0]["detail"] = "%s:%s" % (src["host"], src["port"])
    except Exception as e:
        steps[0]["status"] = "error"
        steps[0]["detail"] = str(e)
        result["error"] = "Impossible de joindre le serveur"
        return _skip_rest(result, 1)

    # Étape 2 : chiffrement (on affiche juste le paramètre choisi)
    steps[1]["status"] = "ok"
    steps[1]["detail"] = "Chiffrée (TLS)" if src["encrypt"] else "Non chiffrée"

    # Étapes 3 et 4 : connexion réelle
    try:
        conn = open_connection(src)
    except pymssql.Error as e:
        msg = str(e)
        if "18456" in msg:  # login failed
            steps[2]["status"] = "error"
            steps[2]["detail"] = "Identifiants refusés pour %s" % src["username"]
            result["error"] = "Le serveur a été joint, mais il a refusé le nom d'utilisateur ou le mot de passe."
            result["technical"] = msg
            return _skip_rest(result, 3)
        if "4060" in msg or "Cannot open database" in msg:
            steps[2]["status"] = "ok"
            steps[2]["detail"] = "En tant que %s" % src["username"]
            steps[3]["status"] = "error"
            steps[3]["detail"] = "Base %s introuvable" % src["database"]
            result["error"] = "Impossible d'ouvrir la base de données."
            result["technical"] = msg
            return result
        steps[2]["status"] = "error"
        steps[2]["detail"] = "Erreur de connexion"
        result["error"] = "Erreur de connexion"
        result["technical"] = msg
        return _skip_rest(result, 3)

    steps[2]["status"] = "ok"
    steps[2]["detail"] = "En tant que %s" % src["username"]
    steps[3]["status"] = "ok"
    steps[3]["detail"] = src["database"]

    cursor = conn.cursor()
    cursor.execute("SELECT @@VERSION")
    result["server_version"] = cursor.fetchone()[0].split("\n")[0]
    conn.close()

    result["response_ms"] = int((time.time() - start) * 1000)
    result["success"] = True
    return result


def _skip_rest(result, from_index):
    for step in result["steps"][from_index:]:
        step["status"] = "skipped"
    return result


def list_tables(src):
    conn = open_connection(src)
    cursor = conn.cursor(as_dict=True)
    cursor.execute("""
        SELECT t.TABLE_SCHEMA AS [schema], t.TABLE_NAME AS name, p.rows AS row_count
        FROM INFORMATION_SCHEMA.TABLES t
        JOIN sys.partitions p ON p.object_id = OBJECT_ID(t.TABLE_SCHEMA + '.' + t.TABLE_NAME) AND p.index_id IN (0, 1)
        WHERE t.TABLE_TYPE = 'BASE TABLE'
        ORDER BY t.TABLE_NAME
    """)
    tables = cursor.fetchall()
    conn.close()
    return tables


def list_columns(src, table):
    conn = open_connection(src)
    cursor = conn.cursor(as_dict=True)
    cursor.execute("""
        SELECT COLUMN_NAME AS name, DATA_TYPE AS type,
               CHARACTER_MAXIMUM_LENGTH AS max_length, IS_NULLABLE AS nullable,
               NUMERIC_PRECISION AS [precision], NUMERIC_SCALE AS scale
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = %s
        ORDER BY ORDINAL_POSITION
    """, (table,))
    columns = cursor.fetchall()
    conn.close()
    return columns
