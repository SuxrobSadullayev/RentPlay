#!/usr/bin/env bash
# Lokal PostgreSQL'ni boshqarish (Docker yo'q muhit uchun).
#   ./scripts/db.sh start | stop | status | psql
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="$ROOT/backend/.venv/lib/python3.12/site-packages/pgserver/pginstall/bin"
DATA="$ROOT/.pgdata"
PORT=5433

case "${1:-}" in
  start)
    if [ ! -d "$DATA" ]; then
      "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 >/dev/null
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
