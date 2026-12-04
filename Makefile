# Makefile

PYTHON ?= .venv/bin/python
UV ?= uv

.PHONY: install dev app check ui-check db-migrate db-seed import-legacy review clean

install:
	$(UV) sync --all-groups
	cd web && npm install

dev:
	./scripts/dev.sh

app:
	cd web && npm run build
	$(PYTHON) -m uvicorn api.main:app --host 127.0.0.1 --port 8000

check:
	$(PYTHON) -m ruff check src api tests migrations
	$(PYTHON) -m pytest
	cd web && npm run typecheck
	cd web && npm run build
	./node_modules/.bin/impeccable detect web/src --quiet || true

ui-check:
	cd web && npx playwright test

db-migrate:
	$(PYTHON) -m alembic upgrade head

db-seed:
	$(PYTHON) -m src.seed

import-legacy:
	$(PYTHON) -m src.importer --source data

review:
	$(PYTHON) scripts/review.py

clean:
	rm -rf out/exports out/review web/dist web/test-results
