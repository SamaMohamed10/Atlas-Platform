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
RUN_MIGRATIONS="${RUN_MIGRATIONS:-1}"

if [ "$RUN_MIGRATIONS" != "0" ] && [ "$RUN_MIGRATIONS" != "false" ] && [ "$RUN_MIGRATIONS" != "no" ]; then
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] Step 1: Running Alembic migrations..."
    echo "  ✓ Alembic is the SOURCE OF TRUTH for schema"
    echo "  ✓ Migrations rebuild schema from scratch if needed"
    echo ""
    
    # Run migrations and capture output
    if alembic upgrade head; then
        echo "[$(date +'%Y-%m-%d %H:%M:%S')] ✓ Migrations completed successfully"
    else
        MIGRATION_EXIT_CODE=$?
        echo "[$(date +'%Y-%m-%d %H:%M:%S')] ✗ Migrations failed with exit code $MIGRATION_EXIT_CODE"
        exit $MIGRATION_EXIT_CODE
    fi
else
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] Skipping migrations (RUN_MIGRATIONS=$RUN_MIGRATIONS)"
    echo "  ⚠ WARNING: If database doesn't exist or is corrupted,"
    echo "           the app will fail when trying to access tables"
    echo ""
fi

echo ""
echo "============================================"
echo "Starting FastAPI application..."
echo "============================================"
echo ""

# Execute the command (usually uvicorn)
exec "$@"


