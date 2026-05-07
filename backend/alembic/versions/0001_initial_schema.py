"""initial schema

Revision ID: 0001_initial_schema
Revises: 
Create Date: 2026-05-07

"""
from alembic import op
import sqlalchemy as sa

revision = '0001_initial_schema'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # companies
    op.create_table(
        'companies',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('official_company_name', sa.String(length=256), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_companies_id', 'companies', ['id'])
    op.create_index('ix_companies_official_company_name', 'companies', ['official_company_name'], unique=True)

    # scientists
    op.create_table(
        'scientists',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('company_id', sa.Integer(), nullable=True),
        sa.Column('full_name', sa.String(length=128), nullable=False),
        sa.Column('email', sa.String(length=256), nullable=False),
        sa.Column('password', sa.String(length=256), nullable=False),
        sa.ForeignKeyConstraint(['company_id'], ['companies.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_scientists_id', 'scientists', ['id'])
    op.create_index('ix_scientists_company_id', 'scientists', ['company_id'])
    op.create_index('ix_scientists_email', 'scientists', ['email'], unique=True)

    # ai_models
    op.create_table(
        'ai_models',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('model_name', sa.String(length=128), nullable=False),
        sa.Column('model_type', sa.String(length=128), nullable=False),
        sa.Column('adjustable_parameters', sa.JSON(), nullable=True),
        sa.Column('dataset_path', sa.String(length=512), nullable=True),
        sa.Column('target_column', sa.String(length=128), nullable=True),
        sa.Column('training_status', sa.String(length=32), nullable=False),
        sa.Column('metrics', sa.JSON(), nullable=True),
        sa.Column('accuracy', sa.Float(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_ai_models_id', 'ai_models', ['id'])
    op.create_index('ix_ai_models_model_name', 'ai_models', ['model_name'], unique=True)

    # data
    op.create_table(
        'data',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('scientist_id', sa.Integer(), nullable=False),
        sa.Column('data', sa.JSON(), nullable=True),
        sa.Column('meta_data', sa.JSON(), nullable=True),
        sa.Column('data_file_blob', sa.LargeBinary(), nullable=True),
        sa.Column('metadata_file_blob', sa.LargeBinary(), nullable=True),
        sa.Column('data_file_path', sa.String(length=512), nullable=True),
        sa.Column('metadata_file_path', sa.String(length=512), nullable=True),
        sa.Column('data_storage_provider', sa.String(length=64), nullable=True),
        sa.Column('metadata_storage_provider', sa.String(length=64), nullable=True),
        sa.Column('data_integrity_hash', sa.String(length=128), nullable=True),
        sa.Column('metadata_integrity_hash', sa.String(length=128), nullable=True),
        sa.Column('data_content_hash', sa.String(length=128), nullable=True),
        sa.Column('metadata_content_hash', sa.String(length=128), nullable=True),
        sa.Column('data_file_size_bytes', sa.Integer(), nullable=True),
        sa.Column('metadata_file_size_bytes', sa.Integer(), nullable=True),
        sa.Column('data_row_count', sa.Integer(), nullable=True),
        sa.Column('data_column_count', sa.Integer(), nullable=True),
        sa.Column('metadata_row_count', sa.Integer(), nullable=True),
        sa.Column('metadata_column_count', sa.Integer(), nullable=True),
        sa.Column('data_encryption', sa.String(length=64), nullable=True),
        sa.Column('metadata_encryption', sa.String(length=64), nullable=True),
        sa.Column('sample_id_header', sa.String(length=128), nullable=True),
        sa.Column('patient_id_header', sa.String(length=128), nullable=True),
        sa.Column('is_time_series', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['scientist_id'], ['scientists.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_data_id', 'data', ['id'])
    op.create_index('ix_data_scientist_id', 'data', ['scientist_id'])
    op.create_index('ix_data_sample_id_header', 'data', ['sample_id_header'])
    op.create_index('ix_data_patient_id_header', 'data', ['patient_id_header'])

    # pipelines
    op.create_table(
        'pipelines',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('scientist_id', sa.Integer(), nullable=False),
        sa.Column('data_id', sa.Integer(), nullable=True),
        sa.Column('ai_model_id', sa.Integer(), nullable=True),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('model_used', sa.String(length=128), nullable=True),
        sa.Column('hyper_parameters', sa.JSON(), nullable=True),
        sa.Column('operations_queue', sa.JSON(), nullable=True),
        sa.ForeignKeyConstraint(['scientist_id'], ['scientists.id']),
        sa.ForeignKeyConstraint(['data_id'], ['data.id']),
        sa.ForeignKeyConstraint(['ai_model_id'], ['ai_models.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_pipelines_id', 'pipelines', ['id'])
    op.create_index('ix_pipelines_scientist_id', 'pipelines', ['scientist_id'])
    op.create_index('ix_pipelines_data_id', 'pipelines', ['data_id'])
    op.create_index('ix_pipelines_ai_model_id', 'pipelines', ['ai_model_id'])

    # experiments
    op.create_table(
        'experiments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('pipeline_id', sa.Integer(), nullable=False),
        sa.Column('results_type', sa.String(length=128), nullable=False),
        sa.Column('results', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['pipeline_id'], ['pipelines.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_experiments_id', 'experiments', ['id'])
    op.create_index('ix_experiments_pipeline_id', 'experiments', ['pipeline_id'])


def downgrade() -> None:
    op.drop_table('experiments')
    op.drop_table('pipelines')
    op.drop_table('data')
    op.drop_table('ai_models')
    op.drop_table('scientists')
    op.drop_table('companies')
