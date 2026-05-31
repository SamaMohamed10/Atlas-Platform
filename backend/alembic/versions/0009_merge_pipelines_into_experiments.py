"""merge pipelines into experiments (strict in-place)

Revision ID: 0009_merge_pipelines_into_experiments
Revises: 0008_refactor_join_and_transpose
Create Date: 2026-05-30

"""

from __future__ import annotations

import json

from alembic import op
import sqlalchemy as sa


revision = "0009_merge_pipelines_into_experiments"
down_revision = "0008_refactor_join_and_transpose"
branch_labels = None
depends_on = None


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(conn)
    return column_name in [c["name"] for c in inspector.get_columns(table_name)]


def _index_exists(conn, table_name: str, index_name: str) -> bool:
    inspector = sa.inspect(conn)
    return index_name in [idx["name"] for idx in inspector.get_indexes(table_name)]


def _table_exists(conn, table_name: str) -> bool:
    inspector = sa.inspect(conn)
    return table_name in inspector.get_table_names()


def _json_or_none(value):
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return value
    return value


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "experiments", "scientist_id"):
        op.add_column("experiments", sa.Column("scientist_id", sa.Integer(), nullable=True))
    if not _column_exists(conn, "experiments", "ai_model_id"):
        op.add_column("experiments", sa.Column("ai_model_id", sa.Integer(), nullable=True))
    if not _column_exists(conn, "experiments", "model_used"):
        op.add_column("experiments", sa.Column("model_used", sa.String(length=128), nullable=True))
    if not _column_exists(conn, "experiments", "hyper_parameters"):
        op.add_column("experiments", sa.Column("hyper_parameters", sa.JSON(), nullable=True))
    if not _column_exists(conn, "experiments", "operations_queue"):
        op.add_column("experiments", sa.Column("operations_queue", sa.JSON(), nullable=True))

    if _table_exists(conn, "pipelines") and _column_exists(conn, "experiments", "pipeline_id"):
        rows = conn.execute(
            sa.text(
                """
                SELECT
                    e.id AS experiment_id,
                    p.scientist_id AS scientist_id,
                    p.ai_model_id AS ai_model_id,
                    p.model_used AS model_used,
                    p.hyper_parameters AS hyper_parameters,
                    p.operations_queue AS operations_queue,
                    p.name AS pipeline_name
                FROM experiments e
                JOIN pipelines p ON e.pipeline_id = p.id
                """
            )
        ).mappings().all()

        for row in rows:
            conn.execute(
                sa.text(
                    """
                    UPDATE experiments
                    SET
                        scientist_id = :scientist_id,
                        ai_model_id = :ai_model_id,
                        model_used = :model_used,
                        hyper_parameters = :hyper_parameters,
                        operations_queue = :operations_queue,
                        name = COALESCE(name, :pipeline_name)
                    WHERE id = :experiment_id
                    """
                ),
                {
                    "scientist_id": row["scientist_id"],
                    "ai_model_id": row["ai_model_id"],
                    "model_used": row["model_used"],
                    "hyper_parameters": _json_or_none(row["hyper_parameters"]),
                    "operations_queue": _json_or_none(row["operations_queue"]),
                    "pipeline_name": row["pipeline_name"],
                    "experiment_id": row["experiment_id"],
                },
            )

    with op.batch_alter_table("experiments") as batch_op:
        batch_op.alter_column("scientist_id", existing_type=sa.Integer(), nullable=False)

    if not _index_exists(conn, "experiments", "ix_experiments_scientist_id"):
        op.create_index("ix_experiments_scientist_id", "experiments", ["scientist_id"], unique=False)
    if not _index_exists(conn, "experiments", "ix_experiments_ai_model_id"):
        op.create_index("ix_experiments_ai_model_id", "experiments", ["ai_model_id"], unique=False)

    if _column_exists(conn, "experiments", "pipeline_id"):
        with op.batch_alter_table("experiments") as batch_op:
            batch_op.drop_column("pipeline_id")

    if _table_exists(conn, "pipelines"):
        op.drop_table("pipelines")


def downgrade() -> None:
    raise NotImplementedError("Downgrade is not supported for 0009_merge_pipelines_into_experiments")
