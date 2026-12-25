"""Barcha SQLAlchemy modellarini bitta joyda import qilish.

Alembic `Base.metadata` orqali jadvallarni ko'radi, lekin model fayli
import qilinmasa, u jadval haqida bilmaydi. Yangi modul qo'shilganda
uning models.py faylini shu yerga qo'shish kerak.
"""

from app.modules.users.models import User, UserRole  # noqa: F401
from app.modules.auth.models import AuthSession, OtpCode  # noqa: F401
from app.modules.audit.models import AuditLog  # noqa: F401
from app.modules.locations.models import City, District, Region  # noqa: F401
from app.modules.listings.models import (  # noqa: F401
    Listing,
    ListingAccessory,
    ListingGame,
    ListingImage,
)
from app.modules.availability.models import AvailabilityBlock, BusyDay  # noqa: F401
from app.modules.bookings.models import Booking, BookingEvent  # noqa: F401
from app.modules.payments.models import LedgerEntry, Payment, PaymentEvent  # noqa: F401
from app.modules.payouts.models import Payout, PayoutCard, PayoutItem  # noqa: F401
from app.modules.handovers.models import HandoverPhoto, HandoverRecord  # noqa: F401
from app.modules.messaging.models import Conversation, Message, MessageReport  # noqa: F401
from app.modules.reviews.models import Review  # noqa: F401
from app.modules.disputes.models import Dispute, DisputeEvent, DisputeEvidence  # noqa: F401
from app.modules.notifications.models import Notification  # noqa: F401
from app.modules.telegram.models import TelegramLink  # noqa: F401
