# AGENTS.md

Project entry point for agents and humans.

## Read first

1. `docs/plan.md` - scope, decisions, phases.
2. `docs/decisions.md` - decision log.
3. `PRODUCT.md` - who uses the app and why.
4. `DESIGN.md` - visual contract.

## Commands

| Command | What it does |
| --- | --- |
| `make install` | Sync the Python env and install frontend deps |
| `make dev` | FastAPI on `:8000` and Vite on `:5173` |
| `make app` | Build the frontend and serve everything on `:8000` |
| `make check` | Ruff, pytest, TypeScript, build, detector |
| `make ui-check` | Playwright flows, screenshots and accessibility |
| `make db-migrate` | Apply Alembic migrations |
| `make db-seed` | Load deterministic demo data |
| `make import-legacy` | Import the current `data/*.csv` once |
| `make review` | Build the review packet in `out/review/` |

## Architecture

- `src/` - domain, services, database, solver, renderers, CSV.
- `api/` - FastAPI app and routes.
- `web/` - React + TypeScript + Vite UI.
- `data/app.db` - SQLite, the source of truth. Never committed.
- `out/` - generated PDF, PNG and exports. Never committed.

## Data rules

- SQLite is canonical. CSV is a secondary import/export format.
- Dates are ISO `YYYY-MM-DD` in the database and API; the UI shows `DD/MM/YYYY`.
- `member_id` is the identity. Names are labels.
- No XLSX. No personal data or live database in git.
- Migration and seed files are committed.

## UI rules

- Dark only. Tokens live in one CSS file.
- pt-BR copy, direct verbs, `DD/MM/YYYY`.
- Desktop is the editing target; mobile is read-only.
- Status never depends on color alone.
- Reuse `web/src/components/ui`; no new dependency without a reason.
- Read `DESIGN.md` before changing the interface.

## Git flow

- One short branch per slice (`chore/foundation`, `feat/shell`, ...).
- Conventional commits.
- Record architecture, flow or visual decisions in `docs/decisions.md`.
- Merge into `main` with `--no-ff` after the review packet is accepted.

## Definition of done

- `make check` and `make ui-check` pass.
- No console errors and no 5xx responses.
- Screenshots at 1440px and 1024px reviewed.
- `DESIGN.md` and `docs/decisions.md` updated when the change deserves it.
- Depois de qualquer alteração, entregue o banco sem períodos, eventos, atribuições e
  publicações, para o fluxo começar do zero. Equipe, papéis, indisponibilidades e modelos ficam.
  Faça backup antes de limpar.

## Traps

- `data/` and `out/` are gitignored on purpose.
- The solver runs in a thread; do not block the event loop.
- Output is generated on demand from the database, never from an intermediate CSV.
- The legacy importer runs once and never rewrites the CSVs.
