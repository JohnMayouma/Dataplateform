# Point d'entrée de l'API : assemble les routes, initialise les services et sert l'interface web
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api import admin, auth, benchmarks, catalog, jobs, query, sources, users
from app.api.deps import current_user
from app.core import database
from app.services import s3
from app.services.sources import ensure_default_source
from app.services.users import ensure_default_admin

FRONTEND_DIR = "/code/frontend"


@asynccontextmanager
async def lifespan(app):
    database.init_db()
    try:
        s3.ensure_bucket()
    except Exception as e:
        print("Bucket S3 non créé :", e)
    ensure_default_source()
    ensure_default_admin()
    yield


app = FastAPI(title="Data Platform API", lifespan=lifespan)

# Public : la connexion. Tout le reste exige une session valide (cookie).
app.include_router(auth.router)
for module in (sources, jobs, catalog, query, benchmarks, users, admin):
    app.include_router(module.router, dependencies=[Depends(current_user)])


@app.middleware("http")
async def no_cache_for_ui(request, call_next):
    """Le navigateur revérifie les fichiers de l'interface à chaque chargement (réponse 304 s'ils n'ont pas changé) :
    après une mise à jour, il ne mélange jamais d'anciens et de nouveaux fichiers JavaScript."""
    response = await call_next(request)
    if request.url.path.startswith("/ui"):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/ui/")


# Le frontend (HTML/CSS/JS) est servi par FastAPI sur /ui
app.mount("/ui", StaticFiles(directory=FRONTEND_DIR, html=True), name="ui")
