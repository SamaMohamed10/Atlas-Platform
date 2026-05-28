"""add dataset abundance type and transpose options

Revision ID: 0006_add_dataset_options
Revises: 0005_move_data_id_to_experiments
Create Date: 2026-05-28

"""
from alembic import op
import sqlalchemy as sa


revision = '0006_add_dataset_options'
down_revision = '0005_move_data_id_to_experiments'
branch_labels = None
depends_on = None


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, 'data', 'abundance_type'):
        op.add_column('data', sa.Column('abundance_type', sa.String(length=16), nullable=True))
        conn.execute(sa.text("UPDATE data SET abundance_type = 'relative' WHERE abundance_type IS NULL"))
        op.alter_column('data', 'abundance_type', existing_type=sa.String(length=16), nullable=False)

    if not _column_exists(conn, 'data', 'is_transposed'):
        op.add_column('data', sa.Column('is_transposed', sa.Boolean(), nullable=True))
        conn.execute(sa.text('UPDATE data SET is_transposed = false WHERE is_transposed IS NULL'))
        op.alter_column('data', 'is_transposed', existing_type=sa.Boolean(), nullable=False)


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, 'data', 'is_transposed'):
        op.drop_column('data', 'is_transposed')

    if _column_exists(conn, 'data', 'abundance_type'):
        op.drop_column('data', 'abundance_type')
