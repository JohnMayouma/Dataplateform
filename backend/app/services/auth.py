# Authentification : mots de passe hachés (PBKDF2-SHA256 avec sel) et sessions stockées côté serveur
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta

from app.core import database
from app.services import settings

COOKIE_NAME = "dp_session"
ITERATIONS = 200000


def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), ITERATIONS).hex()
    return "pbkdf2_sha256$%d$%s$%s" % (ITERATIONS, salt, digest)


def verify_password(password, stored):
    try:
        _, iterations, salt, digest = stored.split("$")
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(iterations)).hex()
    return hmac.compare_digest(candidate, digest)   # comparaison en temps constant


# empreinte factice : on calcule toujours un hachage, que le compte existe ou non (même temps de réponse)
_DUMMY_HASH = hash_password(secrets.token_hex(8))


def _now():
    return datetime.now().isoformat(timespec="seconds")


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def authenticate(username, password):
    """Retourne l'utilisateur si l'identifiant et le mot de passe sont bons et le compte actif, sinon None."""
    conn = database.get_connection()
    user = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    valid = verify_password(password, user["password_hash"] if user else _DUMMY_HASH)
    if not (user and valid and user["active"]):
        conn.close()
        return None
    conn.execute("UPDATE users SET last_login = ? WHERE id = ?", (_now(), user["id"]))
    conn.commit()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    conn.close()
    return user


def create_session(user_id):
    """Crée une session et retourne (jeton à mettre dans le cookie, durée en heures)."""
    token = secrets.token_urlsafe(32)
    hours = settings.get("session_hours")
    now = datetime.now()
    conn = database.get_connection()
    conn.execute("DELETE FROM sessions WHERE expires_at < ?", (_now(),))   # ménage des sessions expirées
    conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)",
                 (_token_hash(token), user_id, now.isoformat(timespec="seconds"),
                  (now + timedelta(hours=hours)).isoformat(timespec="seconds")))
    conn.commit()
    conn.close()
    return token, hours


def user_for_token(token):
    """Utilisateur actif lié à ce jeton de session encore valide, sinon None."""
    if not token:
        return None
    conn = database.get_connection()
    user = conn.execute(
        "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id "
        "WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1", (_token_hash(token), _now())).fetchone()
    conn.close()
    return user


def delete_session(token):
    if not token:
        return
    conn = database.get_connection()
    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))
    conn.commit()
    conn.close()


def delete_user_sessions(user_id, keep_token=None):
    """Déconnecte un utilisateur partout (sauf éventuellement la session courante)."""
    conn = database.get_connection()
    if keep_token:
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", (user_id, _token_hash(keep_token)))
    else:
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    conn.commit()
    conn.close()
