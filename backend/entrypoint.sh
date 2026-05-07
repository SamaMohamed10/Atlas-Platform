#!/bin/sh
set -e

# Enable debug output if DEBUG is set
if [ "${DEBUG:-0}" = "1" ]; then
    set -x
fi

echo "============================================"
echo "Atlas Backend - Docker Entrypoint"
echo "============================================"
echo ""
echo "Execution order:"
echo "1. Run Alembic migrations (if enabled)"
echo "2. Start FastAPI application"
echo ""

# Check if migrations should be run
# DEFAULT: Run migrations (this is the safe default)
RUN_MIGRATIONS="${RUN_MIGRATIONS:-0}"

if [ "$RUN_MIGRATIONS" != "0" ] && [ "$RUN_MIGRATIONS" != "false" ] && [ "$RUN_MIGRATIONS" != "no" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] Step 1: Running Alembic migrations..."
    echo "  ⚠ NOTE: Running migrations from the backend is disabled by default in this simplified setup."
    echo "  ⚠ To run migrations, use: docker compose run --rm migrate"
    echo ""
else
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] Skipping migrations (RUN_MIGRATIONS=$RUN_MIGRATIONS)"
fi
    

echo ""
echo "============================================"
echo "Starting FastAPI application..."
echo "============================================"
echo ""

# Execute the command (usually uvicorn)
exec "$@"


