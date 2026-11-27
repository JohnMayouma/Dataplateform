# Dépendances FastAPI partagées : utilisateur connecté et contrôle du rôle administrateur
from fastapi import Depends, HTTPException, Request

from app.services import auth


def current_user(request: Request):
    """Utilisateur de la session (cookie). Répond 401 si personne n'est connecté."""
    user = auth.user_for_token(request.cookies.get(auth.COOKIE_NAME))
    if user is None:
        raise HTTPException(401, "Session expirée ou absente : reconnectez-vous")
    return user


def require_admin(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Action réservée aux administrateurs")
    return user
