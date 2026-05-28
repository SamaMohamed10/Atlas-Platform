"""add experiment name column and backfill from results JSON

Revision ID: 0004_add_experiment_name
Revises: 0003_public_flags
Create Date: 2026-05-28

"""
from alembic import op
import sqlalchemy as sa
import json


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols


revision = '0004_add_experiment_name'
down_revision = '0003_public_flags'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, 'experiments', 'name'):
        op.add_column('experiments', sa.Column('name', sa.String(length=128), nullable=True))

        # Backfill `name` from JSON `results`->'experiment_name' when available
        res = conn.execute(sa.text('SELECT id, results FROM experiments'))
        rows = res.fetchall()
        for r in rows:
            exp_id = r[0]
            results = r[1]
            if not results:
                continue
            try:
                data = json.loads(results)
            except Exception:
                continue
            name = data.get('experiment_name')
            if name:
                conn.execute(sa.text('UPDATE experiments SET name = :name WHERE id = :id'), {'name': name, 'id': exp_id})


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, 'experiments', 'name'):
        op.drop_column('experiments', 'name')
