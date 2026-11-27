# Comptes utilisateurs : création, modification, rôles et protections (dernier administrateur...)
import os
import re
from datetime import datetime

from app.core import database
from app.services import auth

ROLES = ("admin", "user")


def public(row):
    """Utilisateur sans l'empreinte du mot de passe, prêt à être envoyé au navigateur."""
    data = dict(row)
    data.pop("password_hash", None)
    data["active"] = bool(data["active"])
    return data


def list_users():
    conn = database.get_connection()
    rows = conn.execute("SELECT * FROM users ORDER BY role, username").fetchall()
    conn.close()
    return rows


def get_user(user_id):
    conn = database.get_connection()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    return row


def validate_password(password):
    if len(password) < 8 or not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        raise ValueError("Le mot de passe doit faire au moins 8 caractères, avec au moins une lettre et un chiffre")


def _validate_fields(full_name, email, role):
    if not full_name or not full_name.strip():
        raise ValueError("Saisissez le nom complet")
    if email and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise ValueError("Adresse e-mail invalide")
    if role not in ROLES:
        raise ValueError("Rôle inconnu : %s" % role)


def create_user(username, full_name, email, password, role):
    username = (username or "").strip().lower()
    if not re.match(r"^[a-z0-9._-]{3,30}$", username):
        raise ValueError("Identifiant : 3 à 30 caractères parmi a-z, 0-9, point, tiret et souligné")
    _validate_fields(full_name, email, role)
    validate_password(password)
    conn = database.get_connection()
    if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
        conn.close()
        raise ValueError("L'identifiant « %s » est déjà utilisé" % username)
    cur = conn.execute(
        "INSERT INTO users (username, full_name, email, password_hash, role, active, created_at) VALUES (?,?,?,?,?,1,?)",
        (username, full_name.strip(), (email or "").strip() or None, auth.hash_password(password), role,
         datetime.now().isoformat(timespec="seconds")))
    conn.commit()
    user_id = cur.lastrowid
    conn.close()
    return get_user(user_id)


def active_admin_count(exclude_id=None):
    conn = database.get_connection()
    count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id <> ?",
                         (exclude_id or -1,)).fetchone()[0]
    conn.close()
    return count


def update_user(user_id, full_name=None, email=None, role=None, active=None):
    user = get_user(user_id)
    full_name = full_name if full_name is not None else user["full_name"]
    email = email if email is not None else (user["email"] or "")
    role = role if role is not None else user["role"]
    active = bool(user["active"]) if active is None else bool(active)
    _validate_fields(full_name, email, role)
    # on ne laisse jamais la plateforme sans administrateur actif
    if user["role"] == "admin" and user["active"] and (role != "admin" or not active) and active_admin_count(user_id) == 0:
        raise ValueError("Impossible : c'est le dernier administrateur actif")
    conn = database.get_connection()
    conn.execute("UPDATE users SET full_name = ?, email = ?, role = ?, active = ? WHERE id = ?",
                 (full_name.strip(), email.strip() or None, role, int(active), user_id))
    conn.commit()
    conn.close()
    if not active:
        auth.delete_user_sessions(user_id)   # un compte désactivé est déconnecté immédiatement
    return get_user(user_id)


def set_password(user_id, password):
    validate_password(password)
    conn = database.get_connection()
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (auth.hash_password(password), user_id))
    conn.commit()
    conn.close()


def delete_user(user_id):
    user = get_user(user_id)
    if user["role"] == "admin" and user["active"] and active_admin_count(user_id) == 0:
        raise ValueError("Impossible : c'est le dernier administrateur actif")
    auth.delete_user_sessions(user_id)
    conn = database.get_connection()
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()


def ensure_default_admin():
    """Au premier démarrage, crée le compte "admin" (mot de passe : variable ADMIN_PASSWORD)."""
    conn = database.get_connection()
    has_users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] > 0
    conn.close()
    if not has_users:
        create_user("admin", "Administrateur", None, os.getenv("ADMIN_PASSWORD", "Admin_2026!"), "admin")
