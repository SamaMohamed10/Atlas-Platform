"""refactor join and transpose

Revision ID: 0008_refactor_join_and_transpose
Revises: 0007_add_metadata_transpose
Create Date: 2026-05-30

"""
from alembic import op
import sqlalchemy as sa


revision = '0008_refactor_join_and_transpose'
down_revision = '0007_add_metadata_transpose'
branch_labels = None
depends_on = None


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols


def upgrade() -> None:
    conn = op.get_bind()

    # Drop old columns
    if _column_exists(conn, 'data', 'is_transposed'):
        op.drop_column('data', 'is_transposed')
    if _column_exists(conn, 'data', 'is_metadata_transposed'):
        op.drop_column('data', 'is_metadata_transposed')

    # Add new columns
    if not _column_exists(conn, 'data', 'abundance_join_col'):
        op.add_column('data', sa.Column('abundance_join_col', sa.String(length=128), nullable=True))
    if not _column_exists(conn, 'data', 'metadata_join_col'):
        op.add_column('data', sa.Column('metadata_join_col', sa.String(length=128), nullable=True))
    if not _column_exists(conn, 'data', 'abundance_prefix_add'):
        op.add_column('data', sa.Column('abundance_prefix_add', sa.String(length=128), nullable=True))
    if not _column_exists(conn, 'data', 'abundance_prefix_del'):
        op.add_column('data', sa.Column('abundance_prefix_del', sa.String(length=128), nullable=True))
    if not _column_exists(conn, 'data', 'abundance_suffix_add'):
        op.add_column('data', sa.Column('abundance_suffix_add', sa.String(length=128), nullable=True))
    if not _column_exists(conn, 'data', 'abundance_suffix_del'):
        op.add_column('data', sa.Column('abundance_suffix_del', sa.String(length=128), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()

    # Re-add old columns
    if not _column_exists(conn, 'data', 'is_transposed'):
        op.add_column('data', sa.Column('is_transposed', sa.Boolean(), nullable=False, server_default='false'))
    if not _column_exists(conn, 'data', 'is_metadata_transposed'):
        op.add_column('data', sa.Column('is_metadata_transposed', sa.Boolean(), nullable=False, server_default='false'))

    # Drop new columns
    if _column_exists(conn, 'data', 'abundance_join_col'):
        op.drop_column('data', 'abundance_join_col')
    if _column_exists(conn, 'data', 'metadata_join_col'):
        op.drop_column('data', 'metadata_join_col')
    if _column_exists(conn, 'data', 'abundance_prefix_add'):
        op.drop_column('data', 'abundance_prefix_add')
    if _column_exists(conn, 'data', 'abundance_prefix_del'):
        op.drop_column('data', 'abundance_prefix_del')
    if _column_exists(conn, 'data', 'abundance_suffix_add'):
        op.drop_column('data', 'abundance_suffix_add')
    if _column_exists(conn, 'data', 'abundance_suffix_del'):
        op.drop_column('data', 'abundance_suffix_del')
