# Sélection des données à extraire : choix des colonnes et filtres sur les lignes
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from app.services import sqlserver
from app.services.sqlserver import quote_name

OPERATORS = ("=", "<>", "<", "<=", ">", ">=", "like", "is null", "is not null")
WITHOUT_VALUE = ("is null", "is not null")

INTEGER_TYPES = ("int", "bigint", "smallint", "tinyint")
NUMBER_TYPES = ("decimal", "numeric", "money", "smallmoney", "float", "real")
DATETIME_TYPES = ("datetime", "datetime2", "smalldatetime")
TEXT_TYPES = ("char", "varchar", "nchar", "nvarchar", "text", "ntext")


def select_columns(all_columns, wanted):
    """Colonnes à extraire, dans l'ordre de la table. wanted vide ou None = toutes les colonnes."""
    if not wanted:
        return list(all_columns)
    known = [c["name"] for c in all_columns]
    unknown = [name for name in wanted if name not in known]
    if unknown:
        raise ValueError("Colonne inconnue : %s" % ", ".join(unknown))
    return [c for c in all_columns if c["name"] in wanted]


def convert_value(column, text):
    """Transforme la valeur saisie (texte) dans le type de la colonne. Lève ValueError si elle est invalide."""
    kind = column["type"].lower()
    try:
        if kind in INTEGER_TYPES:
            return int(text)
        if kind in NUMBER_TYPES:
            return Decimal(str(text).replace(",", "."))
        if kind == "date":
            return date.fromisoformat(str(text)[:10])
        if kind in DATETIME_TYPES:
            return datetime.fromisoformat(str(text))
        if kind == "bit":
            return 1 if str(text).lower() in ("1", "true", "oui", "vrai") else 0
    except (ValueError, InvalidOperation):
        raise ValueError("Valeur invalide pour %s (%s) : « %s »" % (column["name"], column["type"], text))
    return str(text)


def build_where(filters, columns):
    """Transforme la liste de filtres en conditions SQL paramétrées.
    Retourne (liste de conditions, liste de paramètres). Les conditions sont combinées avec AND."""
    by_name = {c["name"]: c for c in columns}
    conditions, params = [], []
    for f in filters or []:
        column = by_name.get(f["column"])
        if column is None:
            raise ValueError("Filtre : colonne inconnue « %s »" % f["column"])
        operator = f["operator"].lower()
        if operator not in OPERATORS:
            raise ValueError("Filtre : opérateur non supporté « %s »" % f["operator"])
        name = quote_name(column["name"])
        if operator in WITHOUT_VALUE:
            conditions.append("%s %s" % (name, operator.upper()))
            continue
        if f.get("value") in (None, ""):
            raise ValueError("Filtre sur %s : saisissez une valeur" % column["name"])
        if operator == "like":
            if column["type"].lower() not in TEXT_TYPES:
                raise ValueError("Filtre : LIKE ne s'applique qu'aux colonnes texte (%s est %s)" % (column["name"], column["type"]))
            params.append(str(f["value"]))
        else:
            params.append(convert_value(column, f["value"]))
        conditions.append("%s %s %%s" % (name, operator.upper() if operator == "like" else operator))
    return conditions, params


def where_clause(conditions):
    return " WHERE " + " AND ".join(conditions) if conditions else ""


def preview(src, table, all_columns, wanted, filters, limit=5):
    """Nombre de lignes qui seront extraites + quelques lignes d'exemple (sans rien écrire)."""
    columns = select_columns(all_columns, wanted)
    conditions, params = build_where(filters, all_columns)
    where = where_clause(conditions)
    conn = sqlserver.open_connection(src)
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM %s%s" % (quote_name(table), where), tuple(params))
    total = cursor.fetchone()[0]
    cursor.execute("SELECT TOP %d %s FROM %s%s" % (limit, ", ".join(quote_name(c["name"]) for c in columns), quote_name(table), where),
                   tuple(params))
    rows = [[None if v is None else str(v) for v in row] for row in cursor.fetchall()]
    conn.close()
    return {"row_count": total, "columns": [c["name"] for c in columns], "rows": rows}
