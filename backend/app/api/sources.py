# Routes des sources de données : connexion, test et exploration des tables (Parties 1 et 4)
import re
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import current_user, require_admin
from app.core import database
from app.schemas import PreviewIn, SourceIn
from app.services import activity, selection, sqlserver
from app.services.sources import find_source, list_sources, public

router = APIRouter(prefix="/sources", tags=["sources"])


def get_source_or_404(source_id):
    row = find_source(source_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Source introuvable")
    return row


@router.get("")
def get_sources():
    return [public(r) for r in list_sources()]


@router.post("", status_code=201)
def create_source(source: SourceIn, admin=Depends(require_admin)):
    source_id = re.sub(r"[^a-z0-9_-]", "-", source.name.lower())
    if find_source(source_id):
        raise HTTPException(status_code=409, detail="Ce nom de connexion existe déjà")
    conn = database.get_connection()
    conn.execute(
        "INSERT INTO sources (id, name, host, port, database, username, password, encrypt, trust_cert, timeout) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (source_id, source.name, source.host, source.port, source.database, source.username,
         source.password, int(source.encrypt), int(source.trust_cert), source.timeout),
    )
    conn.commit()
    conn.close()
    activity.record(admin["username"], "Source ajoutée", "%s (%s:%s / %s)" % (source_id, source.host, source.port, source.database))
    return public(find_source(source_id))


@router.post("/test")
def test_new_source(source: SourceIn):
    """Teste une connexion avant de l'enregistrer (formulaire du wireframe)."""
    return sqlserver.test_connection(source.dict())


@router.post("/{source_id}/test")
def test_saved_source(source_id: str, user=Depends(current_user)):
    """Teste une source enregistrée et mémorise le résultat (statut + date du test)."""
    result = sqlserver.test_connection(get_source_or_404(source_id))
    conn = database.get_connection()
    conn.execute(
        "UPDATE sources SET status = ?, last_test = ?, last_error = ? WHERE id = ?",
        ("connected" if result["success"] else "failed",
         datetime.now().isoformat(timespec="seconds"), result["error"], source_id),
    )
    conn.commit()
    conn.close()
    activity.record(user["username"], "Test de connexion", "%s : %s" % (source_id, "réussi" if result["success"] else "échec"))
    return result


@router.get("/{source_id}/tables")
def get_tables(source_id: str):
    source = get_source_or_404(source_id)
    try:
        return sqlserver.list_tables(source)
    except Exception as e:
        raise HTTPException(status_code=502, detail="Connexion impossible : %s" % e)


@router.get("/{source_id}/tables/{table}/columns")
def get_columns(source_id: str, table: str):
    source = get_source_or_404(source_id)
    try:
        columns = sqlserver.list_columns(source, table)
    except Exception as e:
        raise HTTPException(status_code=502, detail="Connexion impossible : %s" % e)
    if not columns:
        raise HTTPException(status_code=404, detail="Table introuvable")
    return columns


@router.post("/{source_id}/tables/{table}/preview")
def preview_selection(source_id: str, table: str, body: PreviewIn):
    """Nombre de lignes et premières lignes qui seraient extraites avec ces colonnes et ces filtres."""
    source = get_source_or_404(source_id)
    try:
        columns = sqlserver.list_columns(source, table)
        if not columns:
            raise HTTPException(status_code=404, detail="Table introuvable")
        return selection.preview(source, table, columns, body.columns, [f.dict() for f in body.filters], min(max(body.limit, 1), 20))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail="Connexion impossible : %s" % e)
