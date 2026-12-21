# CLAUDE.md — RentPlay

P2P marketplace for renting PlayStation 4/5 consoles in Uzbekistan (UZS). The full spec (TZ, in Uzbek) is
`docs/TZ.md`; progress and the stage list are in `docs/ROADMAP.md`.

## Working with the owner

- The owner is **learning backend development** (Python + FastAPI). This is their first real project.
- **Claude writes all the code.** The owner does not want homework or to type code themselves.
- After each step, explain **in Uzbek** what was done, **why**, and what each file or concept is for:
  the reasoning, the security/business rule behind it, and the TZ section it comes from.
  Tables and short code fragments help. Explanations are how they learn, so don't skip them.
- Communicate in Uzbek.

## Stack (deliberate deviation from the TZ)

The TZ says NestJS + Prisma. The owner chose **FastAPI** instead. The architecture and business rules stay as in the TZ.

FastAPI · SQLAlchemy 2 (async, asyncpg) · Alembic · Pydantic v2 · PostgreSQL 16 · pytest.
Later: Redis + ARQ (background jobs, rate limiting), Next.js frontend.

## Layout and conventions

```
backend/app/
├── core/          config, database (Base + UUID/timestamp mixins), security, exceptions, pagination, phone, sms
├── modules/<x>/   models.py · schemas.py · service.py (ALL business rules) · router.py (thin) · dependencies.py
├── api/router.py  register every module router here
├── models.py      import every module's models here (Alembic autogenerate needs it)
└── cli.py         server commands (create-superadmin)
```

- The service layer raises `AppError` subclasses (`core/exceptions.py`), never `HTTPException`.
  Error format: `{"error": {"code", "message"}}`. Messages are in Uzbek.
- One `commit` per public service method. Audit records (`audit.service.record`) go in the same transaction.
- Money is an integer in tiyin. UUID PKs. `created_at`/`updated_at` everywhere. Phones are normalized to `+998XXXXXXXXX`.
- Protect routes with `CurrentUser`/`CurrentAuth`. For roles, use `require_roles(...)` at router level when possible.
- Comments and docstrings are in Uzbek.

## Migrations

- `alembic revision --autogenerate -m "..."`. **Always review the generated file**, then test
  `upgrade` → `downgrade -1` → `upgrade`.
- Migrations must be data-safe (expand → migrate → contract). The test suite downgrades to base with data present.
- Never edit an applied migration after the project is deployed. Until then, it is allowed when needed.

## Tests

- `cd backend && pytest`. Tests use the separate DB `rentplay_test` (override with `TEST_DATABASE_URL`) and truncate tables before each test.
- Helpers are in `tests/helpers.py` (`register`, `make_user(..., roles=...)`, `age_otps`, `error_code`). `FakeSms` captures OTP codes.
- For each new security or business rule: add a test, then temporarily break the rule and confirm the test fails (we've done this every stage).

## Git workflow (owner's rule — see docs/GIT_WORKFLOW.md)

- `main` = production. Merge `develop` → `main` **only when the owner agrees** it is release-ready. Never commit to main.
- `develop` = integration, close to main, used to watch progress.
- Section branches: `backend`, `frontend`, `ui-ux`, `devops`. Daily work happens there.
- When a ROADMAP stage is done and tests pass: `git merge --no-ff <section>` into `develop`, push both.
- Commit messages are in English and end with the Co-Authored-By line for Claude.

## Running locally

`docker compose up -d` (Postgres on port 5433). Without Docker, use `./scripts/db.sh start`.
Then `cd backend`, activate the venv, `alembic upgrade head`, `python -m app.cli seed-locations`, and `uvicorn app.main:app --reload`. Full guide: `docs/SETUP.md`.

## Status (2026-12-22)

Done: stages 0–8 (foundation, DB, auth with OTP/JWT/rotating refresh sessions, users/roles/admin/audit log,
locations, listings, catalog, availability). 179 tests.
- Listings: status machine DRAFT → PENDING_MODERATION → ACTIVE/REJECTED, PAUSED, ARCHIVED (soft delete);
  admin moderation `/admin/listings` (approve/reject with reason, audit log). Content edits or a new image on an
  ACTIVE/PAUSED listing send it back to moderation; price/terms edits and image reordering don't.
  `pickup_address` is never in public output. Other owners' listings → 404.
- Images: `app/core/storage.py` (`Storage` protocol; `LocalStorage` in dev, served at `/media`; S3 later).
  Uploads are re-encoded to WebP by Pillow (`listings/images.py`): format sniffed from bytes, EXIF/GPS stripped,
  orientation applied, ≤2000px, pixel-bomb guard. Max 10 images; first image (sort_order 0) is the main one.
  File first then DB (file deleted on DB failure); on delete DB first then file.
- Catalog `GET /listings` (TZ 5): `CatalogFilters` query model (q, city/district, several console_model/condition,
  min/max price, max_deposit, delivery, pickup, min_controllers) + sort newest/price_asc/price_desc, always with `id`
  as tiebreaker. Returns light `ListingCardOut`; unused relationships are `raiseload`ed. Indexes (status, published_at)
  and (status, daily_price): measured 0.1 ms vs 18 ms on 100k rows. `extra="forbid"` can't be used on the query model
  (it would reject `limit`/`offset`).
  Later: date filter (stage 8), rating sort/filter (13), "most booked" sort (9), featured listings (14), pg_trgm for `q`.
- Availability (`modules/availability`): `availability_blocks` (HOST_BLOCK | BOOKING, inclusive start/end, private note)
  + `listing_busy_days` with **PRIMARY KEY (listing_id, day)** — one row per busy day, so the DB itself forbids
  double booking (no btree_gist/EXCLUDE needed; rentals are whole days). `occupy()` doesn't commit (stage 9 calls it
  inside the booking transaction), uses a SAVEPOINT and maps the PK violation to 409 DATES_UNAVAILABLE.
  "Today" = `core/clock.today()` in Asia/Tashkent, never `date.today()`. Blocks ≤180 days, ≤365 days ahead.
  Public `GET /listings/{id}/availability` shows merged busy ranges only (no kind/note).
  Catalog `start_date`/`end_date`: NOT EXISTS busy day + min/max rental days.
**Next: stage 9 — Bookings** (state machine, host confirmation, EXPIRED; booking occupies days via `occupy(kind=BOOKING)`
in the same transaction; add `booking_id` to `availability_blocks`; forbid archiving listings with active bookings).

Locations reference data lives in `app/modules/locations/data.py`; load it with `python -m app.cli seed-locations`
(idempotent, never deletes, keeps `is_active`). Tests that need it use the `seeded` fixture pattern in `tests/test_locations.py`.

Open items:
- Password-login rate limiting (needs Redis).
- Real SMS provider (Eskiz.uz). In dev, OTP codes print to the uvicorn console as `[DEV SMS]`.
- Host identity verification (`verification_requests`): reuse `Storage`, but documents must be PRIVATE (not under /media).
- Upload body size: Starlette buffers the whole multipart body; limit it at nginx (`client_max_body_size`) in stage 15.
- Archiving a listing must be blocked when it has active/future bookings (stage 9, TODO in listings/service.py).
- The pip-based `pgserver` Postgres has no contrib extensions (btree_gist, pg_trgm). Don't design features that require them
  unless the owner sets up Docker on every machine.
