# Routes de connexion : se connecter, se déconnecter, son profil et son mot de passe
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.api.deps import current_user
from app.schemas import LoginIn, PasswordChangeIn, ProfileIn
from app.services import activity, auth, users

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, response: Response):
    user = auth.authenticate(body.username.strip().lower(), body.password)
    if user is None:
        activity.record(body.username.strip()[:30], "Connexion refusée")
        time.sleep(0.5)   # ralentit les essais de mots de passe en série
        raise HTTPException(401, "Identifiant ou mot de passe incorrect, ou compte désactivé")
    token, hours = auth.create_session(user["id"])
    response.set_cookie(auth.COOKIE_NAME, token, max_age=hours * 3600, httponly=True, samesite="lax")
    activity.record(user["username"], "Connexion")
    return users.public(user)


@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(auth.COOKIE_NAME)
    user = auth.user_for_token(token)
    auth.delete_session(token)
    response.delete_cookie(auth.COOKIE_NAME)
    if user:
        activity.record(user["username"], "Déconnexion")
    return {"ok": True}


@router.get("/me")
def me(user=Depends(current_user)):
    return users.public(user)


@router.put("/me")
def update_profile(body: ProfileIn, user=Depends(current_user)):
    try:
        updated = users.update_user(user["id"], full_name=body.full_name, email=body.email or "")
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity.record(user["username"], "Profil modifié")
    return users.public(updated)


@router.post("/me/password")
def change_password(body: PasswordChangeIn, request: Request, user=Depends(current_user)):
    if not auth.verify_password(body.current_password, user["password_hash"]):
        raise HTTPException(400, "Le mot de passe actuel est incorrect")
    try:
        users.set_password(user["id"], body.new_password)
    except ValueError as e:
        raise HTTPException(400, str(e))
    auth.delete_user_sessions(user["id"], keep_token=request.cookies.get(auth.COOKIE_NAME))   # déconnecte les autres appareils
    activity.record(user["username"], "Mot de passe modifié")
    return {"ok": True}
