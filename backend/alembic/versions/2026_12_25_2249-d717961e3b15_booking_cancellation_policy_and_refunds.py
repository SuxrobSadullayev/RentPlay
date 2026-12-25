"""booking cancellation policy and refunds

Mavjud bronlar bilan ishlaydi (expand): eski bronlar hozirgi siyosatni oladi, to'langanlarga topshirish
muddati qo'yiladi, REFUND_PENDING'dagilar uchun ledger'ga "ijarachiga qarz" yozuvi qo'shiladi.

Revision ID: d717961e3b15
Revises: ec1c9766037d
Create Date: 2026-12-25 22:49:30.200548

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'd717961e3b15'
down_revision: Union[str, Sequence[str], None] = 'ec1c9766037d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Siyosat matni shu yerda ataylab takrorlangan: migratsiya kodga bog'liq bo'lsa, sozlama o'zgarganda o'zgarib qolardi.
POLICY = ('[{"days_before": 2, "refund_bps": 10000}, {"days_before": 1, "refund_bps": 5000}, '
          '{"days_before": 0, "refund_bps": 0}]')


def upgrade() -> None:
    """Upgrade schema.

    Eski kod bilan yonma-yon ISHLAMAYDI (NOT NULL va CHECK): ishlab turgan serverda avval api to'xtatiladi
    (docs/DEPLOY.md, 6-bo'lim).
    """
    op.add_column('bookings', sa.Column('cancellation_policy', postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                                        server_default=sa.text(f"'{POLICY}'::jsonb")))
    op.alter_column('bookings', 'cancellation_policy', server_default=None)  # yangi bronga nusxani ilova yozadi
    op.add_column('bookings', sa.Column('refund_amount', sa.BigInteger(), nullable=True))

    # Shu paytgacha qaytarish faqat to'liq bo'lgan. Summa baribir ledger'dan olinadi: downgrade → upgrade qilinsa,
    # qisman qaytarilgan bron "to'liq" bo'lib qolmasin.
    op.execute("""
        UPDATE bookings b SET refund_amount = COALESCE(
            CASE WHEN b.status = 'REFUNDED' THEN
                (SELECT -sum(l.amount) FROM ledger_entries l
                 WHERE l.booking_id = b.id AND l.account = 'PROVIDER_CLEARING' AND l.amount < 0) END, b.total_amount)
        WHERE b.status IN ('REFUND_PENDING', 'REFUNDED')
    """)
    # Topshirish muddati: boshlanish kuni oxiri (Toshkent). Kuni o'tib ketganlar deploy paytida birdaniga
    # yopilib qolmasin — host'ga kamida 24 soat beriladi.
    op.execute("""
        UPDATE bookings SET expires_at = GREATEST(
            (start_date + 1)::timestamp AT TIME ZONE 'Asia/Tashkent', now() + interval '24 hours')
        WHERE status = 'PAID'
    """)
    # Qaytarish kutilayotgan bronlar: host va komissiya qarzi → ijarachiga qarz (payments/ledger.py, 1-bosqich).
    op.execute("""
        WITH pending AS MATERIALIZED (
            SELECT gen_random_uuid() AS entry_group, b.id AS booking_id, p.id AS payment_id,
                   b.total_amount, b.host_payout_amount, b.commission_amount
            FROM bookings b JOIN payments p ON p.booking_id = b.id AND p.status = 'SUCCESS'
            WHERE b.status = 'REFUND_PENDING'
        )
        INSERT INTO ledger_entries (id, entry_group, booking_id, payment_id, account, amount, description)
        SELECT gen_random_uuid(), entry_group, booking_id, payment_id, e.account, e.amount, 'Qaytarish kerak'
        FROM pending CROSS JOIN LATERAL (VALUES
            ('HOST_PAYABLE', host_payout_amount), ('PLATFORM_REVENUE', commission_amount),
            ('REFUND_PAYABLE', -total_amount)) AS e(account, amount)
        WHERE e.amount <> 0
    """)
    op.execute("""
        UPDATE payments SET status = 'REFUND_PENDING' FROM bookings b
        WHERE b.id = payments.booking_id AND b.status = 'REFUND_PENDING' AND payments.status = 'SUCCESS'
    """)

    op.create_check_constraint(op.f('ck_bookings_refund_range'), 'bookings',
                               'refund_amount IS NULL OR refund_amount BETWEEN 0 AND total_amount')
    op.create_check_constraint(op.f('ck_bookings_refund_amount_known'), 'bookings',
                               "status NOT IN ('REFUND_PENDING', 'REFUNDED') OR COALESCE(refund_amount, 0) > 0")


def downgrade() -> None:
    """Downgrade schema. Eski kod qisman qaytarishni bilmaydi: REFUND_PENDING yana "to'liq qaytariladi" bo'ladi."""
    # Ledger faqat qo'shiladi: "ijarachiga qarz" yozuvlari teskarisi bilan yopiladi.
    op.execute("""
        WITH accrued AS MATERIALIZED (
            SELECT g.entry_group, gen_random_uuid() AS new_group
            FROM (SELECT DISTINCT l.entry_group FROM ledger_entries l JOIN bookings b ON b.id = l.booking_id
                  WHERE b.status = 'REFUND_PENDING' AND l.account = 'REFUND_PAYABLE') g
        )
        INSERT INTO ledger_entries (id, entry_group, booking_id, payment_id, account, amount, description)
        SELECT gen_random_uuid(), a.new_group, l.booking_id, l.payment_id, l.account, -l.amount, 'Migratsiya orqaga qaytarildi'
        FROM ledger_entries l JOIN accrued a ON a.entry_group = l.entry_group
    """)
    op.execute("UPDATE payments SET status = 'SUCCESS' WHERE status = 'REFUND_PENDING'")
    op.execute("UPDATE disputes SET category = 'OTHER' WHERE category = 'RENTER_NO_SHOW'")
    op.execute("UPDATE bookings SET expires_at = NULL WHERE status = 'PAID'")
    op.drop_constraint(op.f('ck_bookings_refund_amount_known'), 'bookings', type_='check')
    op.drop_constraint(op.f('ck_bookings_refund_range'), 'bookings', type_='check')
    op.drop_column('bookings', 'refund_amount')
    op.drop_column('bookings', 'cancellation_policy')
