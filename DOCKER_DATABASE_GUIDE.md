# Docker & Database Troubleshooting Guide

## Overview

This guide explains how the database initialization works with **Alembic migrations** and how to troubleshoot Docker issues.

## Architecture: Alembic is the Schema Manager

### The Workflow

```
Docker Container Startup
    ↓
entrypoint.sh runs
    ├─ Step 1: alembic upgrade head
    │   └─ Applies all pending migrations (creates/modifies tables)
    └─ Step 2: uvicorn starts FastAPI
        ├─ lifespan.__aenter__() runs
        │   └─ initialize_database_alembic() validates (doesn't create tables)
        └─ App ready
```

### Key Principle: Alembic is the SOURCE OF TRUTH

- ✅ **Alembic manages schema changes** (creates tables, adds columns, etc.)
- ✅ **Other developers get consistent schema** (by running same migrations)
- ❌ **SQLAlchemy's `create_all()` is NOT used** (would conflict with Alembic)
- ❌ **Your local schema changes only matter if versioned** (as Alembic migrations)

---

## How It Works with Your Changes

### Scenario: You Add a New Table

**Your workflow:**
1. Add new SQLAlchemy model in `app/models/`
2. Generate migration:
   ```bash
   alembic revision --autogenerate -m "Add new_table"
   ```
3. Commit migration file to git
4. Other developers pull code
5. Their `docker compose up` runs:
   - `alembic upgrade head` → applies YOUR migration
   - Tables created with your changes
   - No need to delete database or recreate schema

**Result:** ✅ **Seamless for everyone**

### Scenario: Friend Clones Repository

**Their experience:**
```bash
git clone https://github.com/SamaMohamed10/Atlas-Platform
docker compose down -v  # Clean start (optional but recommended)
docker compose up --build
```

**What happens:**
1. Alembic runs all migrations from scratch
2. Database is built with ALL your changes (from all migration files)
3. App starts successfully
4. **They don't need any old versioning** - migrations handle it

---

## Common Workflows

### Adding a New Schema Change

```bash
# 1. Modify your model (e.g., add a column)
nano app/models/experiment.py

# 2. Generate migration
alembic revision --autogenerate -m "Add experiment.created_at"

# 3. Test locally
docker compose restart backend

# 4. Verify in logs
docker compose logs backend | grep "Migrations completed"

# 5. Commit
git add alembic/versions/
git commit -m "Add experiment.created_at field"

# 6. Push - others will auto-apply on pull
git push
```

### Fresh Database (Development)

```bash
# Option 1: Let migrations rebuild
docker compose down -v
docker compose up

# Option 2: Reset manually
docker compose exec backend alembic downgrade base
docker compose exec backend alembic upgrade head
```

### Production Deployment

```bash
# Migrations run automatically
docker compose up --build

# Or explicitly
RUN_MIGRATIONS=1 docker compose up
```

---

## Validation vs. Creation

### What Our Validation Does

| Task | Who Does It | When |
|------|------------|------|
| Create tables | ✅ **Alembic** | During `alembic upgrade head` |
| Modify schema | ✅ **Alembic** | During migrations |
| Validate tables exist | ✅ **Our validation** | After migrations, before app starts |
| Remove corrupted SQLite | ✅ **Our validation** | Only for corrupted files |
| Check Alembic revision | ✅ **Our validation** | Info logging only |

### What It Does NOT Do

- ❌ Does NOT call `SQLAlchemy.create_all()` (Alembic owns this)
- ❌ Does NOT modify your migrations (you do that)
- ❌ Does NOT skip migrations (always runs them first)

---

## Troubleshooting

### Issue: "Table 'X' not found"

**Root cause:** Migrations didn't run

**Fix:**
```bash
# Check if migrations ran
docker compose logs backend | grep "Migrations completed"

# If not, force them
docker compose exec backend alembic upgrade head
```

### Issue: Alembic Says "Can't Find Migration Target"

**Root cause:** Corrupted migration file or conflict

**Fix:**
```bash
# View migration history
docker compose exec backend alembic history

# Try downgrading to base
docker compose exec backend alembic downgrade base

# Then upgrade
docker compose exec backend alembic upgrade head
```

### Issue: "SQLite: disk I/O error"

**Root cause:** Database file is corrupted

**Fix:**
```bash
# Remove corrupted file (migrations will rebuild)
docker compose exec backend rm -f /app/atlas.db
docker compose restart backend

# Verify
docker compose logs backend | grep "Removing corrupted"
```

### Issue: "alembic_version table doesn't exist"

**Reason:** Database exists but no migrations have run

**This is expected on first run** - migrations will create it

```bash
# Watch the migration process
docker compose up --build
docker compose logs -f backend | grep -A 5 "Step 1"
```

---

## Your Friends' Minimal Checklist

When pulling your changes with new migrations:

```bash
# 1. Pull code
git pull

# 2. Rebuild containers (includes migrations)
docker compose down -v
docker compose up --build

# 3. Wait for health check to pass
docker compose ps

# 4. Done! Database is at your schema version
```

**They don't need to:**
- ❌ Manually run migrations
- ❌ Know about old schema versions
- ❌ Delete any files
- ❌ Do anything special

---

## Technical Details

### Migration Order

Every time the app starts:

1. **entrypoint.sh** calls `alembic upgrade head`
   - Reads `alembic/versions/` directory
   - Applies migrations in order (000X_..., 0001_..., etc.)
   - Skips already-applied migrations (tracked in `alembic_version` table)
   - Creates new tables/modifies schema

2. **app/main.py lifespan** calls `initialize_database_alembic()`
   - Validates that expected tables exist
   - Checks Alembic revision
   - Logs status
   - Does NOT create/modify tables

3. **FastAPI starts**
   - Endpoints can query the database
   - Schema matches latest migrations

### Why This Order Matters

```
❌ WRONG: Try to start app before migrations
   └─ Tables don't exist → app crashes

✅ RIGHT: Run migrations FIRST, then start app
   └─ Tables created → app starts successfully
```

---

## Key Files

| File | Purpose |
|------|---------|
| `alembic/versions/*.py` | Migration files (versioned history) |
| `app/core/db_validation.py` | Validation logic (doesn't create tables) |
| `entrypoint.sh` | Runs migrations before starting app |
| `app/main.py` | Validates database after migrations |

---

## Remember

> **Alembic migrations = source of truth for schema**
>
> Everything else (validation, auto-recovery) is just helper logic.
>
> Your colleagues will get the exact schema you committed, just by running migrations.

