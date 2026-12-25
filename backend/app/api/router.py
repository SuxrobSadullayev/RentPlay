"""Barcha modullarning router'larini bitta joyda yig'adi.

Yangi modul (listings, bookings, ...) qo'shilganda faqat shu yerga
bitta qator qo'shiladi; main.py o'zgarmaydi.
"""

from fastapi import APIRouter

from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.availability.router import host_router as host_availability_router
from app.modules.availability.router import router as availability_router
from app.modules.bookings.router import router as bookings_router
from app.modules.handovers.router import router as handovers_router
from app.modules.messaging.router import admin_router as admin_messaging_router
from app.modules.messaging.router import router as messaging_router
from app.modules.reviews.router import admin_router as admin_reviews_router
from app.modules.reviews.router import router as reviews_router
from app.modules.disputes.router import admin_router as admin_disputes_router
from app.modules.disputes.router import router as disputes_router
from app.modules.notifications.router import router as notifications_router
from app.modules.telegram.router import router as telegram_router
from app.modules.files.router import router as files_router
from app.modules.listings.router import admin_router as admin_listings_router
from app.modules.listings.router import host_router as host_listings_router
from app.modules.listings.router import router as listings_router
from app.modules.locations.router import router as locations_router
from app.modules.payments.router import router as payments_router
from app.modules.payouts.router import admin_router as admin_payouts_router
from app.modules.payouts.router import host_router as host_payouts_router
from app.modules.system.router import router as system_router
from app.modules.users.router import router as users_router

api_router = APIRouter()
api_router.include_router(system_router)
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(admin_router)
api_router.include_router(locations_router)
api_router.include_router(listings_router)
api_router.include_router(host_listings_router)
api_router.include_router(admin_listings_router)
api_router.include_router(availability_router)
api_router.include_router(host_availability_router)
api_router.include_router(bookings_router)
api_router.include_router(payments_router)
api_router.include_router(host_payouts_router)
api_router.include_router(admin_payouts_router)
api_router.include_router(handovers_router)
api_router.include_router(messaging_router)
api_router.include_router(admin_messaging_router)
api_router.include_router(reviews_router)
api_router.include_router(admin_reviews_router)
api_router.include_router(disputes_router)
api_router.include_router(admin_disputes_router)
api_router.include_router(notifications_router)
api_router.include_router(telegram_router)
api_router.include_router(files_router)
