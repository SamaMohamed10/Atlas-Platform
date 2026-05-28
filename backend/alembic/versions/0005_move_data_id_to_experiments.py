"""move dataset link from pipelines to experiments

Revision ID: 0005_move_data_id_to_experiments
Revises: 0004_add_experiment_name
Create Date: 2026-05-28

"""
from alembic import op
import sqlalchemy as sa


revision = '0005_move_data_id_to_experiments'
down_revision = '0004_add_experiment_name'
branch_labels = None
depends_on = None


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns(table_name)]
    return column_name in cols


def _index_exists(conn, table_name: str, index_name: str) -> bool:
    inspector = sa.inspect(conn)
    indexes = [idx['name'] for idx in inspector.get_indexes(table_name)]
    return index_name in indexes


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, 'experiments', 'data_id'):
        op.add_column('experiments', sa.Column('data_id', sa.Integer(), nullable=True))

        rows = conn.execute(
            sa.text(
                'SELECT e.id AS experiment_id, p.data_id AS data_id '
                'FROM experiments e '
                'JOIN pipelines p ON e.pipeline_id = p.id'
            )
        ).fetchall()
        for row in rows:
            if row[1] is None:
                continue
            conn.execute(
                sa.text('UPDATE experiments SET data_id = :data_id WHERE id = :id'),
                {'data_id': row[1], 'id': row[0]},
            )

        op.create_index('ix_experiments_data_id', 'experiments', ['data_id'], unique=False)
        op.alter_column('experiments', 'data_id', existing_type=sa.Integer(), nullable=False)

    if _column_exists(conn, 'pipelines', 'data_id'):
        if _index_exists(conn, 'pipelines', 'ix_pipelines_data_id'):
            op.drop_index('ix_pipelines_data_id', table_name='pipelines')
        op.drop_column('pipelines', 'data_id')


def downgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, 'pipelines', 'data_id'):
        op.add_column('pipelines', sa.Column('data_id', sa.Integer(), nullable=True))
        op.create_index('ix_pipelines_data_id', 'pipelines', ['data_id'], unique=False)

        rows = conn.execute(
            sa.text(
                'SELECT e.pipeline_id AS pipeline_id, e.data_id AS data_id '
                'FROM experiments e '
                'WHERE e.data_id IS NOT NULL'
            )
        ).fetchall()
        for row in rows:
            conn.execute(
                sa.text('UPDATE pipelines SET data_id = :data_id WHERE id = :pipeline_id'),
                {'data_id': row[1], 'pipeline_id': row[0]},
            )

    if _index_exists(conn, 'experiments', 'ix_experiments_data_id'):
        op.drop_index('ix_experiments_data_id', table_name='experiments')
    if _column_exists(conn, 'experiments', 'data_id'):
        op.drop_column('experiments', 'data_id')
