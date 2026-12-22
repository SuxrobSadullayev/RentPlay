#!/usr/bin/env bash
# Backend'ning OpenAPI sxemasini openapi.json ga yozadi (server yoki DB kerak emas).
# Keyin `npm run api:types` shu fayldan TypeScript turlarini yaratadi.
set -euo pipefail
cd "$(dirname "$0")/../../backend"
PY="${PYTHON:-.venv/bin/python}"
"$PY" -c "import json, sys; from app.main import app; json.dump(app.openapi(), sys.stdout, indent=2, ensure_ascii=False)" \
  > ../frontend/openapi.json
echo "openapi.json yangilandi"
