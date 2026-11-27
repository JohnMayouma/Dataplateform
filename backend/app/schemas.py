# Modèles des données reçues par l'API (validés automatiquement par Pydantic)
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class SourceIn(BaseModel):
    name: str
    host: str
    port: int = 1433
    database: str
    username: str
    password: str
    encrypt: bool = False
    trust_cert: bool = True
    timeout: int = 30


class RowFilter(BaseModel):
    """Un filtre sur les lignes à extraire : colonne, opérateur, valeur (ex : invoice_date >= 2026-01-01)."""
    column: str
    operator: str                            # =, <>, <, <=, >, >=, like, is null, is not null
    value: Optional[str] = None


class JobIn(BaseModel):
    source_id: str
    table: str
    format: str = "parquet"                  # parquet ou csv
    columns: Optional[List[str]] = None      # colonnes à extraire (None = toutes)
    filters: List[RowFilter] = []            # filtres sur les lignes, combinés avec AND
    partition_by: List[str] = []
    compression: str = "snappy"
    batch_size: int = 50000
    partition_granularity: str = "day"       # day ou month (pour les colonnes de type date)
    mode: str = "overwrite"                  # overwrite ou append
    incremental_column: Optional[str] = None
    target_table: Optional[str] = None
    table_format: str = "hive"               # hive ou iceberg
    register: bool = True


class QueryIn(BaseModel):
    sql: str
    catalog: str = "hive"


class BenchmarkRunIn(BaseModel):
    source_id: str = "sqlserver"
    table: str = "Invoice"
    scenarios: Optional[List[str]] = None     # None = tous
    repeats: int = 3


class PreviewIn(BaseModel):
    columns: Optional[List[str]] = None
    filters: List[RowFilter] = []
    limit: int = 5


# ---------- comptes et administration ----------

class LoginIn(BaseModel):
    username: str
    password: str


class ProfileIn(BaseModel):
    full_name: str
    email: Optional[str] = None


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str


class UserCreateIn(BaseModel):
    username: str
    full_name: str
    email: Optional[str] = None
    password: str
    role: str = "user"                       # admin ou user


class UserUpdateIn(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    active: Optional[bool] = None


class PasswordResetIn(BaseModel):
    new_password: str


class SettingsIn(BaseModel):
    values: Dict[str, Any]
