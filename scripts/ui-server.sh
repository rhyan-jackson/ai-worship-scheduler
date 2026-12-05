#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf out/ui-test out/ui-test-out
mkdir -p out
(cd web && npm run build)
APP_DATA_DIR=out/ui-test APP_OUT_DIR=out/ui-test-out .venv/bin/python -m src.seed
export APP_DATA_DIR=out/ui-test
export APP_OUT_DIR=out/ui-test-out
exec .venv/bin/python -m uvicorn api.main:app --host 127.0.0.1 --port 8010
