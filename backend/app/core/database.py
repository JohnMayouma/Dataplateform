# Petite base SQLite pour mémoriser les sources, les jobs et les résultats des benchmarks
import sqlite3
import os

DB_PATH = os.getenv("APP_DB_PATH", "/data/app.db")


def get_connection():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sources (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            host TEXT NOT NULL,
            port INTEGER NOT NULL DEFAULT 1433,
            database TEXT NOT NULL,
            username TEXT NOT NULL,
            password TEXT NOT NULL,
            encrypt INTEGER DEFAULT 0,
            trust_cert INTEGER DEFAULT 1,
            timeout INTEGER DEFAULT 30,
            status TEXT DEFAULT 'untested',
            last_test TEXT,
            last_error TEXT
        )
    """)
    # un job = une extraction d'une table vers le stockage
    conn.execute("""
        CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL,
            table_name TEXT NOT NULL,
            target_table TEXT NOT NULL,
            format TEXT NOT NULL,
            compression TEXT,
            partition_by TEXT,            -- liste JSON
            partition_granularity TEXT,   -- day / month
            batch_size INTEGER,
            mode TEXT,                    -- overwrite / append
            incremental_column TEXT,
            selected_columns TEXT,        -- liste JSON (NULL = toutes les colonnes)
            filters TEXT,                 -- liste JSON de filtres sur les lignes
            table_format TEXT,            -- hive / iceberg
            register INTEGER DEFAULT 1,
            status TEXT,                  -- pending / running / completed / failed
            phase TEXT,
            total_rows INTEGER,
            progress_rows INTEGER DEFAULT 0,
            rows INTEGER,
            files INTEGER,
            bytes INTEGER,
            extract_seconds REAL,
            upload_seconds REAL,
            register_seconds REAL,
            error TEXT,
            location TEXT,
            trino_table TEXT,
            result TEXT,                  -- JSON : statistiques, schéma, fichiers...
            retry_of TEXT,
            benchmark_run TEXT,
            created_at TEXT,
            started_at TEXT,
            finished_at TEXT
        )
    """)
    # dernière valeur extraite pour le chargement incrémental
    conn.execute("""
        CREATE TABLE IF NOT EXISTS watermarks (
            source_id TEXT, target_table TEXT, column_name TEXT, last_value TEXT,
            PRIMARY KEY (source_id, target_table)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS benchmarks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT, scenario TEXT, family TEXT, description TEXT, params TEXT,
            status TEXT, error TEXT,
            size_bytes INTEGER, files INTEGER, rows INTEGER,
            extract_seconds REAL, load_seconds REAL,
            q1_ms REAL, q2_ms REAL, q3_ms REAL,
            created_at TEXT
        )
    """)
    # comptes de la plateforme (mot de passe haché, jamais en clair)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            email TEXT,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',   -- admin / user
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT,
            last_login TEXT
        )
    """)
    # sessions ouvertes (on ne stocke que l'empreinte SHA-256 du jeton du cookie)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT, expires_at TEXT
        )
    """)
    # journal d'activité : qui a fait quoi et quand
    conn.execute("""
        CREATE TABLE IF NOT EXISTS activity (
            id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, action TEXT, detail TEXT
        )
    """)
    # paramètres de la plateforme (clé -> valeur JSON)
    conn.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)")
    add_missing_columns(conn, "jobs", {"selected_columns": "TEXT", "filters": "TEXT"})
    conn.commit()
    conn.close()


def add_missing_columns(conn, table, columns):
    """Migration simple : ajoute les colonnes absentes d'une base créée avec une ancienne version."""
    existing = [row["name"] for row in conn.execute("PRAGMA table_info(%s)" % table)]
    for name, sql_type in columns.items():
        if name not in existing:
            conn.execute("ALTER TABLE %s ADD COLUMN %s %s" % (table, name, sql_type))
