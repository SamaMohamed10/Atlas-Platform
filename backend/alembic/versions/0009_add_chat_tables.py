"""add chat tables

Revision ID: 0009_add_chat_tables
Revises: 0008_refactor_join_and_transpose
Create Date: 2026-05-31

"""
from alembic import op
import sqlalchemy as sa

revision = '0009_add_chat_tables'
down_revision = '0008_refactor_join_and_transpose'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'chat_threads',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('scientist_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(length=256), nullable=True),
        sa.Column('summary', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['scientist_id'], ['scientists.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_chat_threads_id', 'chat_threads', ['id'])
    op.create_index('ix_chat_threads_scientist_id', 'chat_threads', ['scientist_id'])

    op.create_table(
        'chat_messages',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('thread_id', sa.Integer(), nullable=False),
        sa.Column('role', sa.String(length=32), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('sequence', sa.Integer(), nullable=False),
        sa.Column('metadata', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['thread_id'], ['chat_threads.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_chat_messages_id', 'chat_messages', ['id'])
    op.create_index('ix_chat_messages_thread_id', 'chat_messages', ['thread_id'])
    op.create_index('ix_chat_messages_sequence', 'chat_messages', ['sequence'])


def downgrade() -> None:
    op.drop_index('ix_chat_messages_sequence', table_name='chat_messages')
    op.drop_index('ix_chat_messages_thread_id', table_name='chat_messages')
    op.drop_index('ix_chat_messages_id', table_name='chat_messages')
    op.drop_table('chat_messages')

    op.drop_index('ix_chat_threads_scientist_id', table_name='chat_threads')
    op.drop_index('ix_chat_threads_id', table_name='chat_threads')
    op.drop_table('chat_threads')
