"""telegram links: raqam ↔ Telegram chat bog'lanishi va xabarnomalarning Telegram navbati

Ma'lumotga xavfsiz: yangi jadval va bo'sh (NULL) ustun. Eski xabarnomalar NULL qoladi, lekin ular hech qachon
yuborilmaydi — navbat faqat bog'langandan keyingi va oxirgi 24 soatdagilarni oladi.

Revision ID: ec1c9766037d
Revises: 64c77e47d5cd
Create Date: 2026-12-23 18:19:12.669245

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ec1c9766037d'
down_revision: Union[str, Sequence[str], None] = '64c77e47d5cd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('telegram_links',
    sa.Column('phone', sa.String(length=13), nullable=False),
    sa.Column('chat_id', sa.BigInteger(), nullable=False),
    sa.Column('linked_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_telegram_links')),
    sa.UniqueConstraint('chat_id', name=op.f('uq_telegram_links_chat_id')),
    sa.UniqueConstraint('phone', name=op.f('uq_telegram_links_phone'))
    )
    op.add_column('notifications', sa.Column('telegram_sent_at', sa.DateTime(timezone=True), nullable=True))
    op.create_index('ix_notifications_telegram_pending', 'notifications', ['created_at'], unique=False, postgresql_where=sa.text('telegram_sent_at IS NULL'))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_notifications_telegram_pending', table_name='notifications', postgresql_where=sa.text('telegram_sent_at IS NULL'))
    op.drop_column('notifications', 'telegram_sent_at')
    op.drop_table('telegram_links')
