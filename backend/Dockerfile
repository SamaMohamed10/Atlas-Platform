FROM python:3.12-slim

WORKDIR /app

# Install curl for health checks and other utilities
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*

# Copy requirements and install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Make scripts executable
RUN chmod +x /app/entrypoint.sh /app/healthcheck.sh

# Set default environment variables
ENV APP_ENV=production
ENV RUN_MIGRATIONS=1
ENV DATABASE_URL=sqlite+aiosqlite:///./atlas.db

# Health check: verify the API is responding
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD /app/healthcheck.sh || exit 1

# Run the application
ENTRYPOINT ["sh", "/app/entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]