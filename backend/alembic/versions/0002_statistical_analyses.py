"""add statistical_analyses table

Revision ID: 0002_statistical_analyses
Revises: 0001_initial_schema
Create Date: 2026-05-17

"""
from alembic import op
import sqlalchemy as sa

revision = '0002_statistical_analyses'
down_revision = '0001_initial_schema'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'statistical_analyses',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('analysis_name', sa.String(length=128), nullable=False),
        sa.Column('analysis_type', sa.String(length=64), nullable=False),
        sa.Column('parameters', sa.JSON(), nullable=True),
        sa.Column('dataset_path', sa.String(length=512), nullable=True),
        sa.Column('group_column', sa.String(length=128), nullable=True),
        sa.Column('metadata_columns', sa.JSON(), nullable=True),
        sa.Column('status', sa.String(length=32), nullable=False),
        sa.Column('results', sa.JSON(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_statistical_analyses_id', 'statistical_analyses', ['id'])
    op.create_index(
        'ix_statistical_analyses_analysis_name',
        'statistical_analyses',
        ['analysis_name'],
        unique=True,
    )
    op.create_index(
        'ix_statistical_analyses_analysis_type',
        'statistical_analyses',
        ['analysis_type'],
    )
    op.create_index(
        'ix_statistical_analyses_status',
        'statistical_analyses',
        ['status'],
    )


def downgrade() -> None:
    op.drop_index('ix_statistical_analyses_status', table_name='statistical_analyses')
    op.drop_index('ix_statistical_analyses_analysis_type', table_name='statistical_analyses')
    op.drop_index('ix_statistical_analyses_analysis_name', table_name='statistical_analyses')
    op.drop_index('ix_statistical_analyses_id', table_name='statistical_analyses')
    op.drop_table('statistical_analyses')
