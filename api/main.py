from __future__ import annotations

import threading
import uuid
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError

from src.db.session import get_session_factory, session_scope
from src.services.scheduling import solve_period

from .deps import SessionDep
from .routes import backups, csv, periods, publications, settings, team, templates

PROJECT_ROOT = Path(__file__).resolve().parents[1]
WEB_DIST = PROJECT_ROOT / "web" / "dist"

app = FastAPI(title="Escala", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_request: Request, _exc: IntegrityError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "detail": "Não foi possível salvar: o registro está em uso ou referencia algo "
            "que não existe mais."
        },
    )


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "time": datetime.now().isoformat()}


@app.get("/api/bootstrap")
def bootstrap(session: SessionDep) -> dict:
    from src.services.common import get_settings
    from src.services.periods import list_periods
    from src.services.team import list_members
    from src.services.templates import list_roles, list_templates

    return {
        "settings": get_settings(session),
        "periods": list_periods(session),
        "members": list_members(session),
        "roles": list_roles(session),
        "templates": list_templates(session),
    }


JOBS: dict[str, dict] = {}
JOBS_LOCK = threading.Lock()


@app.post("/api/periods/{period_id}/solve")
def start_solve(period_id: int, sync: bool = False) -> dict:
    with get_session_factory()() as session:
        from src.services.periods import get_period

        get_period(session, period_id)
    if sync:
        with session_scope() as session:
            outcome = solve_period(session, period_id)
        return {"status": "done", "result": _outcome_dict(outcome)}
    job_id = uuid.uuid4().hex
    with JOBS_LOCK:
        JOBS[job_id] = {"id": job_id, "status": "running", "started_at": datetime.now().isoformat()}
    threading.Thread(target=_run_solve, args=(job_id, period_id), daemon=True).start()
    return {"job_id": job_id, "status": "running"}


def _outcome_dict(outcome) -> dict:
    return {
        "status": outcome.status,
        "elapsed_ms": outcome.elapsed_ms,
        "objective": outcome.objective,
        "diagnostics": [item.__dict__ for item in outcome.diagnostics],
        "continuity_warnings": outcome.continuity_warnings,
        "assignments": {
            f"{event_id}:{role_id}:{slot_index}": member_id
            for (event_id, role_id, slot_index), member_id in outcome.assignments.items()
        },
    }


def _run_solve(job_id: str, period_id: int) -> None:
    try:
        with session_scope() as session:
            outcome = solve_period(session, period_id)
        with JOBS_LOCK:
            JOBS[job_id] = {"id": job_id, "status": "done", "result": _outcome_dict(outcome)}
    except Exception as exc:  # pragma: no cover - defensive
        with JOBS_LOCK:
            JOBS[job_id] = {"id": job_id, "status": "error", "detail": str(exc)}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job não encontrado.")
    return job


app.include_router(periods.router, prefix="/api")
app.include_router(team.router, prefix="/api")
app.include_router(templates.router, prefix="/api")
app.include_router(publications.router, prefix="/api")
app.include_router(csv.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(backups.router, prefix="/api")


if WEB_DIST.exists():
    assets = WEB_DIST / "assets"
    if assets.exists():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404)
        candidate = WEB_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(WEB_DIST / "index.html")
