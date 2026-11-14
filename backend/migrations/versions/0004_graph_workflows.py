"""Story layers, relative schedules, and feedback."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004_graph_workflows"
down_revision = "0003_rel_dates"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("nodes", sa.Column("schedule", JSONB, nullable=True))
    op.create_table(
        "layers",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("story_graph_id", sa.BigInteger(), sa.ForeignKey("story_graphs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("color", sa.Text(), nullable=False),
        sa.Column("type_ids", JSONB, nullable=False),
        sa.Column("node_ids", JSONB, nullable=False),
        sa.Column("excluded_node_ids", JSONB, nullable=False),
    )
    op.create_index("ix_layers_story_graph_id", "layers", ["story_graph_id"])
    op.create_table(
        "feedback",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("story_graph_id", sa.BigInteger(), sa.ForeignKey("story_graphs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        *[sa.Column(name, sa.Text(), nullable=False) for name in ("kind", "summary", "details", "area", "status", "resolution")],
        sa.Column("notes", JSONB, nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_feedback_story_graph_id", "feedback", ["story_graph_id"])


def downgrade():
    op.drop_table("feedback")
    op.drop_table("layers")
    op.drop_column("nodes", "schedule")
