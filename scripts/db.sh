#!/usr/bin/env bash
# Lokal PostgreSQL'ni boshqarish (Docker yo'q muhit uchun).
#   ./scripts/db.sh start | stop | status | psql
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# pgserver pip paketi ichidagi PostgreSQL (Docker bo'lmagan kompyuterlar uchun).
# Docker bor bo'lsa, bu skript o'rniga: docker compose up -d
PGBIN="$("$ROOT/backend/.venv/bin/python" -c 'import pgserver, os; print(os.path.join(os.path.dirname(pgserver.__file__), "pginstall", "bin"))' 2>/dev/null)" \
  || { echo "pgserver topilmadi: cd backend && pip install -r requirements.txt"; exit 1; }
DATA="$ROOT/.pgdata"
PORT=5433

case "${1:-}" in
  start)
    if [ ! -d "$DATA" ]; then
      "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 >/dev/null  # trust: parol so'ralmaydi (faqat lokal)
    fi
    "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/server.log" start
    sleep 1
    for db in rentplay rentplay_test; do
      "$PGBIN/psql" -h localhost -p $PORT -U postgres -tc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 \
        || "$PGBIN/psql" -h localhost -p $PORT -U postgres -c "CREATE DATABASE $db" >/dev/null
    done ;;
  stop)   "$PGBIN/pg_ctl" -D "$DATA" stop ;;
  status) "$PGBIN/pg_ctl" -D "$DATA" status ;;
  psql)   shift; db="${1:-rentplay}"; shift || true; exec "$PGBIN/psql" -h localhost -p $PORT -U postgres -d "$db" "$@" ;;
  *) echo "usage: $0 start|stop|status|psql [db]"; exit 1 ;;
esac
