"""add is_public to data and experiments

Revision ID: 0003_public_flags
Revises: 0002_statistical_analyses
Create Date: 2026-05-27

"""
from alembic import op
import sqlalchemy as sa


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols

revision = '0003_public_flags'
down_revision = '0002_statistical_analyses'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    # Add `is_public` to `data` if it doesn't exist
    if not _column_exists(conn, 'data', 'is_public'):
        op.add_column(
            'data',
            sa.Column('is_public', sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    # Add `is_public` to `experiments` if it doesn't exist
    if not _column_exists(conn, 'experiments', 'is_public'):
        op.add_column(
            'experiments',
            sa.Column('is_public', sa.Boolean(), nullable=False, server_default=sa.false()),
        )


def downgrade() -> None:
    conn = op.get_bind()
    # Drop columns only if they exist
    if _column_exists(conn, 'experiments', 'is_public'):
        op.drop_column('experiments', 'is_public')
    if _column_exists(conn, 'data', 'is_public'):
        op.drop_column('data', 'is_public')
