# Routes de la Partie 5 : lancer le benchmark et lire ses résultats
from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import require_admin
from app.schemas import BenchmarkRunIn
from app.services import activity, benchmark

router = APIRouter(prefix="/benchmarks", tags=["benchmarks"])


@router.post("/run", status_code=202)
def start_benchmark(body: BenchmarkRunIn, admin=Depends(require_admin)):
    if benchmark.is_running():
        raise HTTPException(409, "Un benchmark est déjà en cours")
    unknown = benchmark.unknown_scenarios(body.scenarios)
    if unknown:
        raise HTTPException(400, "Scénarios inconnus : %s" % ", ".join(unknown))
    run_id = benchmark.start_in_background(body)
    activity.record(admin["username"], "Benchmark lancé", "run %s" % run_id)
    return {"run_id": run_id, "scenarios": len(body.scenarios or benchmark.SCENARIOS)}


@router.get("/scenarios")
def list_scenarios():
    return [{"name": n, "family": f, "description": d, "params": p} for n, f, d, p in benchmark.SCENARIOS]


@router.get("/latest")
def latest():
    return benchmark.latest_results()
