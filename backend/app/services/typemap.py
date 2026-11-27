# Conversion des types SQL Server -> types Arrow (fichiers Parquet) et types Trino (catalogue)
import pyarrow as pa


def convert_type(col):
    """col = ligne de INFORMATION_SCHEMA.COLUMNS. Retourne (type arrow, type trino)."""
    t = col["type"].lower()
    if t == "int":
        return pa.int32(), "INTEGER"
    if t == "bigint":
        return pa.int64(), "BIGINT"
    if t in ("smallint", "tinyint"):
        return pa.int16(), "SMALLINT"
    if t == "bit":
        return pa.bool_(), "BOOLEAN"
    if t in ("decimal", "numeric"):
        p, s = col["precision"] or 18, col["scale"] or 0
        return pa.decimal128(p, s), "DECIMAL(%d,%d)" % (p, s)
    if t in ("money", "smallmoney"):
        return pa.decimal128(19, 4), "DECIMAL(19,4)"
    if t == "float":
        return pa.float64(), "DOUBLE"
    if t == "real":
        return pa.float32(), "REAL"
    if t == "date":
        return pa.date32(), "DATE"
    if t in ("datetime", "datetime2", "smalldatetime"):
        return pa.timestamp("ms"), "TIMESTAMP(3)"
    # char, varchar, nvarchar, text, uniqueidentifier... -> texte
    return pa.string(), "VARCHAR"


def is_date_type(col):
    return col["type"].lower() in ("date", "datetime", "datetime2", "smalldatetime")
