#!/bin/sh
# Docker health check script for Atlas Backend
# This verifies the FastAPI app is running and the database is accessible

set -e

# Check if the FastAPI health endpoint responds
HEALTH_CHECK=$(curl -sf http://localhost:8000/health || echo "FAILED")

if [ "$HEALTH_CHECK" = "FAILED" ]; then
    echo "❌ Health check failed: FastAPI endpoint not responding"
    exit 1
fi

echo "✓ Health check passed: FastAPI is running"
exit 0
