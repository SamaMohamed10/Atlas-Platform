"""add metadata transpose options

Revision ID: 0007_add_metadata_transpose
Revises: 0006_add_dataset_options
Create Date: 2026-05-30

"""
from alembic import op
import sqlalchemy as sa


revision = '0007_add_metadata_transpose'
down_revision = '0006_add_dataset_options'
branch_labels = None
depends_on = None


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, 'data', 'is_metadata_transposed'):
        op.add_column('data', sa.Column('is_metadata_transposed', sa.Boolean(), nullable=True))
        conn.execute(sa.text('UPDATE data SET is_metadata_transposed = false WHERE is_metadata_transposed IS NULL'))
        op.alter_column('data', 'is_metadata_transposed', existing_type=sa.Boolean(), nullable=False)


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, 'data', 'is_metadata_transposed'):
        op.drop_column('data', 'is_metadata_transposed')
