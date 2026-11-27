# Paramètres de la plateforme, état des services, journal d'activité et tableau de bord
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import current_user, require_admin
from app.schemas import SettingsIn
from app.services import activity, dashboard, health, settings

router = APIRouter(tags=["administration"])


@router.get("/settings")
def get_settings(user=Depends(current_user)):
    """Lisible par tous : le formulaire d'extraction utilise les valeurs par défaut."""
    return settings.get_all()


@router.put("/settings")
def update_settings(body: SettingsIn, admin=Depends(require_admin)):
    before = settings.get_all()
    try:
        after = settings.update(body.values)
    except (ValueError, TypeError) as e:
        raise HTTPException(400, str(e))
    changed = ", ".join("%s : %s → %s" % (k, before[k], after[k]) for k in after if after[k] != before[k])
    activity.record(admin["username"], "Paramètres modifiés", changed or "aucun changement")
    return after


@router.get("/system/health")
def system_health(admin=Depends(require_admin)):
    return health.check_services()


@router.get("/activity")
def list_activity(limit: int = 200, search: Optional[str] = None, action: Optional[str] = None,
                  admin=Depends(require_admin)):
    return activity.recent(min(max(limit, 1), 1000), search, action)


@router.get("/dashboard")
def get_dashboard(user=Depends(current_user)):
    return dashboard.summary()
