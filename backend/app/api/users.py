# Gestion des utilisateurs (réservée aux administrateurs)
from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import require_admin
from app.schemas import PasswordResetIn, UserCreateIn, UserUpdateIn
from app.services import activity, users

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_admin)])


def get_or_404(user_id):
    user = users.get_user(user_id)
    if user is None:
        raise HTTPException(404, "Utilisateur introuvable")
    return user


@router.get("")
def list_users():
    return [users.public(u) for u in users.list_users()]


@router.post("", status_code=201)
def create_user(body: UserCreateIn, admin=Depends(require_admin)):
    try:
        user = users.create_user(body.username, body.full_name, body.email, body.password, body.role)
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity.record(admin["username"], "Utilisateur créé", "%s (%s)" % (user["username"], user["role"]))
    return users.public(user)


@router.put("/{user_id}")
def update_user(user_id: int, body: UserUpdateIn, admin=Depends(require_admin)):
    target = get_or_404(user_id)
    if target["id"] == admin["id"] and (body.role not in (None, "admin") or body.active is False):
        raise HTTPException(400, "Vous ne pouvez pas retirer vos propres droits ni désactiver votre compte")
    try:
        user = users.update_user(user_id, body.full_name, body.email, body.role, body.active)
    except ValueError as e:
        raise HTTPException(400, str(e))
    changes = ", ".join("%s=%s" % (k, v) for k, v in body.dict().items() if v is not None)
    activity.record(admin["username"], "Utilisateur modifié", "%s : %s" % (user["username"], changes))
    return users.public(user)


@router.post("/{user_id}/password")
def reset_password(user_id: int, body: PasswordResetIn, admin=Depends(require_admin)):
    target = get_or_404(user_id)
    try:
        users.set_password(user_id, body.new_password)
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity.record(admin["username"], "Mot de passe réinitialisé", target["username"])
    return {"ok": True}


@router.delete("/{user_id}")
def delete_user(user_id: int, admin=Depends(require_admin)):
    target = get_or_404(user_id)
    if target["id"] == admin["id"]:
        raise HTTPException(400, "Vous ne pouvez pas supprimer votre propre compte")
    try:
        users.delete_user(user_id)
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity.record(admin["username"], "Utilisateur supprimé", target["username"])
    return {"ok": True}
