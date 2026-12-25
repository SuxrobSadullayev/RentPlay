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
Later: ARQ (background jobs).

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

## Frontend (`frontend/`, branch `frontend`)

**Design (owner's choice, deviates from TZ 20.2):** light "travel marketplace" style inspired by safaar.uz — white
background with a dotted pattern (`bg-dots`), bright blue accent `#1f5cff`, pill buttons, white cards with soft
shadows, full-bleed blue hero under a transparent header (`HeaderShell`), white pill search bar, black footer.
Inspiration only: never copy another site's logo, texts or images. Tokens live in `globals.css`.

Next.js 16 (App Router, `cacheComponents: true`) · TypeScript strict · Tailwind 4 · shadcn/ui on **Base UI**
(`render={<Button/>}` instead of `asChild`) · TanStack Query · React Hook Form + Zod · openapi-fetch · Vitest.
**This Next.js differs from older versions** — read `frontend/node_modules/next/dist/docs/` before using an API
(`middleware` is now `src/proxy.ts`; `next/root-params`; request data must sit inside `<Suspense>`).

```
frontend/src/
├── app/[locale]/     root layout + pages; every route lives under /uz or /ru; [...rest] → localized 404
├── i18n/             config, dictionaries/uz.ts (source of truth) + ru.ts (typed: same keys), getDictionary()
│                     (server, root-params), useI18n() (client), localePath()
├── lib/api/          schema.ts (GENERATED), server.ts (openapi-fetch + unwrap), errors.ts (ApiError)
├── lib/format.ts     money: tiyin ↔ so'm, formatUZS
├── components/ui/    shadcn (generated, edit sparingly) · components/layout/ header, footer
└── proxy.ts          adds the locale prefix (cookie → Accept-Language → uz)
```

- UI text never hard-coded: add keys to `uz.ts` and `ru.ts`. Internal links via `localePath(locale, "/x")`.
- API types: after a backend schema change run `npm run api:pull && npm run api:types` (no DB/server needed).
- Money is shown only via `formatUZS(tiyin, locale)`; forms convert with `sumToTiyin`.
- Checks before every commit: `npm run typecheck && npm run lint && npm test && npm run build`.
- On the school machine npm is `node.npm` (snap); a shim dir on PATH lets scripts call `npm`.
- Auth (F1, `src/lib/auth/`, `app/api/`): BFF — the browser never sees tokens. `/api/auth/{send-otp,register,
  verify-otp,login,reset-password,logout}` call the backend and keep access+refresh in httpOnly cookies `rp_at`/`rp_rt`
  (access cookie expires 30 s early). Everything else goes through `/api/backend/<path>` → `/api/v1/<path>`
  (`forwardable.ts` blocks token-issuing `auth/*` and `payments/*`; refresh + one retry on 401). Non-GET requests
  must pass `isSameOrigin` (Sec-Fetch-Site / Origin) — CSRF.
- Pages refresh the session in `proxy.ts` (Server Components can't write cookies); cookies written there via
  `response.cookies` reach the same render. Clearing needs Max-Age=0 AND a past Expires (`clearTokens`), because Next
  re-emits proxy cookies without Max-Age.
- Backend revokes the whole session on refresh-token reuse, so `refreshTokens()` de-duplicates concurrent refreshes
  per process (10 s memo). Several Next instances would need sticky sessions or a shared cache.
- Server code: `getCurrentUser()` (React `cache`, null for guests), `requireUser(locale, path)` → `/login?next=`.
  `?next=` always goes through `safeNextPath` (open-redirect guard). Read the session only inside `<Suspense>`.
- Client IP to the backend (login rate limit, session list): forwarded only with `TRUST_PROXY_HEADERS=true`, i.e.
  behind nginx that overwrites X-Forwarded-For. Next passes a client-supplied X-Forwarded-For through untouched.
- Catalog filters live in the URL (`lib/catalog-params.ts`): parsed and SANITIZED (bad values dropped, so the backend
  never gets a 422), prices in so'm in the URL and tiyin to the backend. Public data (`lib/api/public.ts`) uses
  `"use cache"` + `cacheLife`; on backend failure it returns empty and caches only for seconds.
- "Today" (`todayInTashkent()`) in a Server Component needs `await connection()` first — otherwise Next prerenders a
  stale date. Never call `usePathname()` in the root layout (blocks dynamic routes): the transparent header uses the CSS
  variants `hero-header:` / `overlay:` (`body:has([data-hero])`).
- Listing images are served at `/media/listings/*` on the site's own origin (Next rewrite in dev, nginx in prod).
  Run the backend with `MEDIA_BASE_URL=/media FILES_BASE_URL=/api/v1/files`: private files (handover/evidence photos) come
  as signed `/api/v1/files/<key>?exp&sig` links, proxied by a Next rewrite in dev (nginx `/api/v1/` in prod). Show them with
  a plain `<img>` (they expire in 1h, next/image must not cache them).
- Bookings (F3, `lib/bookings.ts`, `components/booking/`): the price shown is always the backend `/bookings/quote`;
  create sends it as `expected_total`. Buttons follow `bookingActions(status, viewer)` (mirrors the backend; the backend
  still decides). Redirect to Payme only if `isPaymeCheckoutUrl()`. Payme returns to `/bookings/<id>` (no locale —
  the proxy adds it); the page polls while AWAITING_PAYMENT. Local payment test: run the backend with a local
  `PAYME_KEY` and send CreateTransaction + PerformTransaction to `/api/v1/payments/payme` yourself.
- Host panel (F4, `lib/host-listings.ts`, `components/host/`): `/host` = landing (guest / non-host with
  become-host) or dashboard (host). Wizard steps: console → kit → pricing → location → photos → calendar → publish. A new
  listing's first 4 steps stay in the browser and are created in one POST at "location" (the backend requires price and
  city); afterwards each form step PATCHes only its own fields, and the URL keeps `?step=`. Client validation mirrors
  `listings/schemas.py` limits (`LIMITS`); `listingActions(status)` / `readinessProblems()` mirror `service.py`.
  Host data is loaded only in the browser through the BFF (`hostKeys`), never cached on the server.
  `requireHost()` (`lib/auth/require-host.ts`): guest → login, non-host → `/host`.
- Handover/return/disputes (F5, `lib/handover.ts`, `components/booking/handover-*`, `dispute-panel.tsx`): all on the
  booking page. `handoverActions()` / `disputeCategories()` mirror `handovers/service.py` and `OPEN_RULES`. Kit
  differences are computed client-side (`kitDifferences`) because backend `differences` are Uzbek-only strings; they are
  the fallback when the listing can't be loaded. The handover form is prefilled from the listing (host:
  `/host/listings/{id}`), the return form from the handover record. Deposit = recorded facts only (TZ 12, no escrow).
- Chat/notifications (F6, `lib/chat.ts`, `lib/notifications.ts`, `components/chat/`, `components/realtime/`):
  ONE WebSocket for the whole site, opened by `RealtimeConnector` inside `HeaderInbox` (rendered only for logged-in
  users, so logout closes it). Auth: `POST /api/backend/auth/ws-ticket` (60 s ticket) → first message
  `{"type":"auth","ticket"}`; the socket is on the site's own origin (`/api/v1/ws`, Next rewrite in dev, nginx in
  prod). Events are written straight into the TanStack Query cache (`chatKeys`, `notificationKeys`); messages are
  always merged by `seq` (REST reply and WebSocket can deliver the same one). Reconnect 1→30 s, then `catchUp()`
  refetches; the open thread polls every 15 s while offline. `/messages` layout keeps the list mounted; on phones
  the thread page renders `data-chat-open` and the shell hides the list with `has-[...]` variants (no `useParams`
  outside Suspense). Notification texts: uz = backend text as is, ru = `notifications.types[type]` (party-neutral)
  with dates/days taken from the backend body, falling back to the backend text.
- Reviews (F7, `lib/reviews.ts`, `components/reviews/`): `BookingReviews` on COMPLETED bookings, stage from
  `reviewStage()` (write / waiting / done / missed) over `GET /bookings/{id}/reviews` — the backend hides `theirs`
  during the blind period. `StarInput` = real radio inputs (keyboard, screen readers). `UserRating userId role`
  (public `/users/{id}/reviews?role=`) on the booking page (other party) and the listing host card. Listing page:
  first 10 reviews server-cached (`getListingReviews`), the rest via `ListingReviewsMore` in the browser.
- Homepage promo (`lib/promo.ts`, `components/home/hero-carousel.tsx`): hero slides per family (PS5 / PS5 Pro / PS4)
  from `GET /listings/models` (count + cheapest price, public listings only); families without listings are skipped,
  the last slide is for hosts. Slides share one grid cell (no layout shift), hidden ones are `inert`; autoplay 6 s stops
  on hover/focus/pause button/prefers-reduced-motion. Only our own or free-licensed photos without Sony logos; the
  model name appears as text only. Footer carries the PlayStation trademark notice.
- Admin panel (F8, `lib/admin.ts`, `components/admin/`, `app/[locale]/admin/`): `requireAdmin()` in every page's
  Suspense (guest → login, non-staff → 404; the layout is not re-run between pages, so it can't guard). Data in the
  browser via the BFF, keys under `["admin", ...]`, list filters in the URL (`useUrlParams`, `replace`, filter change
  resets `page`). `statusBlockReason()` / `roleActions()` mirror `admin/service.py` only to hide buttons — the backend
  decides (ADMIN can't touch staff, nobody touches SUPER_ADMIN or themselves, audit logs and roles are SUPER_ADMIN only).
  Moderation (F8b): `moderationActions(status)` mirrors the listing admin transitions; reasons go through `ReasonDialog`
  with `REASON_LIMITS` = backend schema limits. Writes use `useAdminMutation` (invalidates its keys + dashboard). Reading
  a whole chat is a one-shot mutation (each read is audited, so never cached or refetched). Names for user IDs come
  from `useUserNames` (shares the `["admin","user",id]` cache with the profile page).
  Bookings/payments/disputes (F8c): `disputeActions()` (take = OPEN; resolve = UNDER_REVIEW and assigned to me) and
  `resolveProblems()` / `resolvePayload()` mirror `disputes/service.py` (`_apply_deposit`: deposit fields only when the
  booking deposit is DISPUTED; CLAIM needs 0 < amount ≤ deposit). The default disputes tab sends
  `?status=OPEN&status=UNDER_REVIEW` (same as the dashboard count). Mark-refunded only on REFUND_PENDING; it never
  touches the Payme transaction (`provider_state` stays 2). Backend `last_name_initial` already ends with a dot.
  Conflict of interest: the backend refuses (403 CONFLICT_OF_INTEREST, `core/exceptions.forbid_own_case`) any admin
  decision where the admin is a party — listing owner, review author/subject, booking renter/host (dispute take/resolve,
  mark-refunded), report reporter/sender; super admins too. The UI hides those buttons via `isOwnCase()` (pages pass
  `actorId` from `requireAdmin()`).
- SEO (F9a): `app/sitemap.ts` (static pages + every active listing via cached `getSitemapListings`, both locales with
  hreflang) and `app/robots.ts` (private sections and `/api/` disallowed). Public pages set
  `alternates: localeAlternates(locale, path)` (canonical + uz/ru/x-default). Absolute URLs come from `SITE_URL`
  (`lib/site.ts`, needed at BUILD time: robots/sitemap are prerendered).
- CSP (F9a, `lib/csp.ts`, set in `proxy.ts`): fresh nonce per request, put on the response AND the forwarded request
  headers (Next reads it to nonce its own scripts). `script-src 'self' 'nonce-…' <hash>` — NOT `'strict-dynamic'`:
  PPR static shells are built once and their chunk `<script src>` tags have no nonce, so `'self'` must stay valid; the
  one inline React script in a shell (`$RT=performance.now()`) is allowed by hash, and `csp.test.ts` fails if Next's
  runtime changes it. Styles use `'unsafe-inline'` (style attributes). An inline `<script>` of our own needs the nonce:
  read it from the request's `Content-Security-Policy` header (the proxy sets no separate `x-nonce`).
- Accessibility (F9c, WCAG 2.2 AA, audited with axe-core on every page): skip link → `<main id="main">`; one h1 per
  page and no skipped heading levels; an `aria-label` must CONTAIN the visible text (use `withCount()` for icon buttons
  with a badge, or `sr-only` text instead of aria-label); text ≥ 4.5:1 (on tinted/blue backgrounds plain
  `text-muted-foreground` or white/75 fail — destructive buttons use `text-rose-800`); links inside running text are
  underlined; touch targets ≥ 24 px; `<dl>` only holds dt/dd groups; image-only links need an `aria-label`.
- E2E (F9d, `frontend/e2e/`, `npm run e2e`): Playwright with the system Chrome (`channel: "chrome"`, never download
  browsers). Runs against a running site + backend; accounts come from `.env.e2e` (git-ignored, see `.env.e2e.example`),
  missing accounts → login-only tests skip. `auth.setup.ts` logs in through the real form once per role and reuses the
  saved state for 5 min only (access token lives 15 min; a refresh rotates the token and a later context holding the
  old one would make the backend revoke the whole session). Selectors use roles + dictionary texts (`t` = uz.ts).
  `pages.spec.ts` = every page: one h1, no CSP violation, no JS error, axe clean — add new pages to its list; CSP is
  read BEFORE axe runs (axe itself uses `new Function`). Data created by a test is cleaned in `afterEach` (a timed-out
  test's own requests are aborted). Run it on the production build too (`E2E_BASE_URL`): strict CSP and 404 metadata
  differ from dev.
- Next keeps the previous route mounted but hidden (React Activity, `style="display: none !important"`) after client
  navigation: page-presence CSS like `body:has([data-hero])` must ignore hidden subtrees, and tests must count only
  `:visible` elements. 404 title: dev takes `[...rest]/page.tsx` metadata, production takes `not-found.tsx` — keep both.
- Import zod only from `@/lib/zod` (ESLint enforces): it sets `jitless`, otherwise Zod's `new Function` probe is reported
  as a CSP violation. Base UI `Checkbox` gives its `id` to the hidden input, so the visible checkbox needs
  `aria-labelledby` (see `CheckRow`).
- Long info texts (FAQ, terms, privacy) live in `src/content/info.ts` and must match the real backend rules.
- Telegram (`lib/telegram.ts`, `components/auth/delivery-note.tsx`, `components/account/telegram-card.tsx`): `send-otp`
  returns `channel` (telegram | sms | telegram_link) + `telegram_url`; `OtpStep` shows where the code went and keeps the
  latest reply (a resend after linking switches to telegram). Bot links are rendered only if `telegramBotName()` accepts
  them (`https://t.me/<name>` exactly). Account card: status via `GET /users/me/telegram` (refetch on window focus — the
  link happens inside Telegram), hidden when the bot is not configured; disconnect = DELETE.
- Base UI gotchas: `DropdownMenuLabel` must sit inside `DropdownMenuGroup` (runtime error #31).
- Uzbek dates: browsers' ICU has no Uzbek month names — use `lib/dates.ts`, never raw `Intl` for `uz`.

## Migrations

- `alembic revision --autogenerate -m "..."`. **Always review the generated file**, then test
  `upgrade` → `downgrade -1` → `upgrade`.
- Migrations must be data-safe (expand → migrate → contract). The test suite downgrades to base with data present.
- Never edit an applied migration after the project is deployed. Until then, it is allowed when needed.

## Tests

- `cd backend && pytest`. Tests use the separate DB `rentplay_test` (override with `TEST_DATABASE_URL`) and truncate tables before each test.
- `conftest.py` blanks the Telegram/Eskiz/Redis settings so a developer's real `.env` never reaches the tests.
- Helpers are in `tests/helpers.py` (`register`, `make_user(..., roles=...)`, `age_otps`, `error_code`). `FakeSms` captures OTP codes.
- For each new security or business rule: add a test, then temporarily break the rule and confirm the test fails (we've done this every stage).

## Git workflow (owner's rule — see docs/GIT_WORKFLOW.md)

- `main` = production. Merge `develop` → `main` **only when the owner agrees** it is release-ready. Never commit to main.
- `develop` = integration, close to main, used to watch progress.
- Section branches: `backend`, `frontend`, `ui-ux`, `devops`. Daily work happens there.
- When a ROADMAP stage is done and tests pass: `git merge --no-ff <section>` into `develop`, push both.
- Commit messages are in English and end with the Co-Authored-By line for Claude.
- The owner said not to ask about routine pushes: once every check passes (tests, typecheck, lint, build, secret scan),
  commit, merge into `develop` and push both without asking. Still ask before `develop` → `main` and before pushes
  to the activity repo.

## Activity graph (owner's personal choice)

- The owner wants every weekday (Mon–Fri) from 2026-08-10 onward to be green on their GitHub contribution graph.
  This is for themselves; it is their decision.
- Backdated commits go ONLY to a separate personal repo (GitHub `SuxrobSadullayev/save`, local copy
  `/opt/goinfre/adellean/activity`, one line per day
  in `log.md`, author and committer date `<day>T18:00:00+05:00`, same git identity as RentPlay). Never put backdated
  or filler commits into RentPlay's history, and never rewrite pushed history for this.
- Weekdays that already have real commits (RentPlay or elsewhere) don't need a log commit.
- **Before every push to that repo, ask the owner** (in Uzbek, e.g. "10.08–18.12 oralig'idagi 95 kunga push qilaymi?")
  with the date range and count. Push only after an explicit yes.

## Running locally

`docker compose up -d` (Postgres on port 5433). Without Docker, use `./scripts/db.sh start`.
Then `cd backend`, activate the venv, `alembic upgrade head`, `python -m app.cli seed-locations`, and `uvicorn app.main:app --reload`. Full guide: `docs/SETUP.md`.

## Status (2026-12-25)

Done: stages 0–15 (foundation, DB, auth with OTP/JWT/rotating refresh sessions, users/roles/admin/audit log,
locations, listings, catalog, availability, bookings, payments, handover/return, messaging, reviews, disputes, notifications, admin API, security/Docker), admin conflict-of-interest guard, Telegram bot (OTP + notifications), OTP abuse limits, cancellation after payment, host payouts. 517 tests.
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
  `GET /listings/models` (declared before `/{slug}`): per-model count + min daily price of public listings, one GROUP BY.
- Availability (`modules/availability`): `availability_blocks` (HOST_BLOCK | BOOKING, inclusive start/end, private note)
  + `listing_busy_days` with **PRIMARY KEY (listing_id, day)** — one row per busy day, so the DB itself forbids
  double booking (no btree_gist/EXCLUDE needed; rentals are whole days). `occupy()` doesn't commit (stage 9 calls it
  inside the booking transaction), uses a SAVEPOINT and maps the PK violation to 409 DATES_UNAVAILABLE.
  "Today" = `core/clock.today()` in Asia/Tashkent, never `date.today()`. Blocks ≤180 days, ≤365 days ahead.
  Public `GET /listings/{id}/availability` shows merged busy ranges only (no kind/note).
  Catalog `start_date`/`end_date`: NOT EXISTS busy day + min/max rental days.
- Bookings (`modules/bookings`): status only changes through `BookingService._transition()` (checks the `TRANSITIONS`
  table, writes `booking_events`, releases days on REJECTED/CANCELLED/EXPIRED/PAYMENT_FAILED). Days are occupied at
  creation (BOOKING block with `booking_id`) in the same transaction. Price is computed on the server; the client sends
  `expected_total` → 409 PRICE_CHANGED if different. Price/commission snapshot on the booking, DB CHECKs on every money
  formula. Commission (`platform_commission_bps`, 10%) on rental only, floored to whole so'm. Deadlines: host 24h,
  payment 12h after approval, both capped at end of start day (Tashkent). EXPIRED is lazy (on create for that listing,
  on read/list, on any action) + `python -m app.cli expire-bookings` for cron. Max 3 pending bookings per renter
  (renter row locked). Contacts (phones, pickup address) only from PAID on.
  Listings with live bookings can't be archived (`live_bookings_exist`).
- Cancellation after payment (TZ 9.5, owner decision D2, `bookings/cancellation.py` = pure math): settings
  `cancellation_policy` tiers (2+ days 100%, 1 day 50%, start day 0%) are SNAPSHOTTED into `bookings.cancellation_policy`
  (JSONB). Renter → tier refund of total_amount (rounded up to whole so'm); host → always 100%, reason required. The kept
  part goes to the host minus a proportional commission (`split()`). `GET /bookings/{id}/cancel-quote`, then `POST cancel`
  with `expected_refund` (409 REFUND_CHANGED if the tier moved). PAID has a deadline: `expires_at` = end of the start day;
  no handover by then → automatic 100% (`_close_overdue`, `cancelled_by=SYSTEM`), actions after it → HANDOVER_OVERDUE.
  Host's "renter did not come" = dispute RENTER_NO_SHOW (PAID, from start_date): outcomes CANCELLED (money to the host) or
  REFUND_PENDING. The host may also dispute at READY_FOR_HANDOVER (no-show / not returned / other), otherwise an
  unconfirmed handover would be stuck forever. Every close of a paid booking goes through `BookingService.close_paid(refund)`: refund 0 → CANCELLED, else
  REFUND_PENDING (days are freed at once) + `notify_admins`. `refund_amount`: NULL = never paid-then-closed, 0 = nothing back.
- Ledger (`payments/ledger.py`, the only writer): a refund is TWO steps — `accrue_refund` at the decision (HOST_PAYABLE and
  PLATFORM_REVENUE shrink, REFUND_PAYABLE grows) and `settle_refund` when the money is sent — so HOST_PAYABLE is always the
  real debt to hosts. PerformTransaction after `end_date` is refused (-31008). Payme CancelTransaction is accepted for PAID and for REFUND_PENDING with a FULL refund only.
- Host payouts (`modules/payouts`, TZ 10.4, owner decision D3: `payout_hold_days`=2, card, no minimum). Stages UPCOMING →
  WAITING → READY → PAID are COMPUTED in `PayoutService._earnings()` from the HOST_PAYABLE balance, never stored. The admin
  sends money by hand, then `POST /admin/payouts` with `expected_amount` + `expected_card_last4` (409 if either changed);
  the `payout_cards` row lock + UNIQUE `payout_items.booking_id` stop double payment. Ledger: HOST_PAYABLE → PAYOUTS_SENT
  (not PROVIDER_CLEARING, whose negatives the dashboard counts as refunds). Full card number: admin due detail only.
- `_expire_overdue` closes each booking in its own savepoint: one broken row is logged, the others still close.
- Payments (`modules/payments`): Payme Merchant API (JSON-RPC) at `POST /payments/payme` — Check/Create/Perform/Cancel/
  CheckTransaction/GetStatement. Basic Auth `Paycom:<PAYME_KEY>` with `compare_digest`; always HTTP 200. Every
  request+response is stored in `payment_events` (errors too, after rollback). Idempotent: repeated Create/Perform/
  Cancel return the first result; `provider_transaction_id` UNIQUE; booking row locked per request. One PENDING
  transaction per booking (-31099). 12h transaction timeout → cancel reason 4 (committed before the error reply).
  Renter: `POST /bookings/{id}/pay` (HOST_APPROVED → AWAITING_PAYMENT, returns checkout URL); PAID only via
  PerformTransaction. Bookings with a PENDING payment never expire and count as live (`has_pending_payment`).
  Refund = Payme CancelTransaction on a performed tx (`is_refundable`, else -31007) → REFUNDED.
  `ledger_entries`: double-entry (PROVIDER_CLEARING +total, HOST_PAYABLE −payout, PLATFORM_REVENUE −commission;
  each group sums to 0; refunds are reversing entries). Append-only enforced by a DB trigger.
- Handovers (`modules/handovers`): the GIVING party creates a record (2–8 photos re-encoded like listing images,
  checklist, condition note), the RECEIVING party confirms. PAID →(host `/handover`)→ READY_FOR_HANDOVER →(renter
  `/start`)→ ACTIVE →(renter `/return`)→ RETURN_PENDING →(host `/complete`)→ COMPLETED, or (host `/report-damage`)→
  DISPUTED. Handover allowed from start_date − 1. Records compare the checklist (handover ↔ listing, return ↔
  handover) as `differences`. `late_days` on return. Host silent for `return_confirm_hours` (48h) → auto COMPLETED
  (same lazy sweep as EXPIRED). Payme refunds only in PAID now.
  Deposit (TZ 12) = recorded facts only, no escrow: REQUIRED → HELD (host got it) → RELEASED / RELEASE_PENDING /
  DISPUTED. Handover photos are served from /media under unguessable keys — must become private (signed URLs) in prod.
- Messaging (`modules/messaging`, TZ 13/19.9): one `conversations` row per booking (UNIQUE booking_id, opened with
  INSERT ... ON CONFLICT DO NOTHING by either party). Only the renter and host see it (others → 404). Messages are
  ordered by a DB identity `seq` (not created_at: now() is the transaction start). Read state = one
  `*_last_read_seq` per party, only moves forward; unread counts in one grouped query. Writable while the booking is
  LIVE or ≤14 days after COMPLETED, else CHAT_CLOSED (read-only). Before PAID, phones/cards/emails/@usernames/t.me
  links are replaced with "[kontakt yashirildi]" (`masking.py`; the original is not stored). Spam: 20 msgs/min per
  sender per chat, 10 images/day (images re-encoded like listing images, `chat/` keys under /media — private in prod).
  Reports (`message_reports`, one per user per message). Admin reads only with a reason → audit `chat.admin_read`.
  WebSocket `/api/v1/ws`: auth in the FIRST message `{"type":"auth","token"}` (not in the URL: logs), close 4401 on
  failure; push only (`message`, `read`), REST stays the source of truth (`?after=<seq>` to catch up). `ChatHub` is
  in-process → needs Redis Pub/Sub with several workers (stage 15). The website sends `{"type":"auth","ticket"}`
  instead: `POST /auth/ws-ticket` gives a 60 s JWT with `type: "ws"` (rejected as an access token and vice versa),
  so the httpOnly access token never reaches browser JavaScript.
- Reviews (`modules/reviews`, TZ 14): one per party per COMPLETED booking, within `review_window_days` (14) of
  completed_at, immutable. Double-blind: `published_at` set when both parties reviewed or the window ends
  (`publish_due`, lazy on read + `tick`). `listings.rating_avg/rating_count` = visible (published, not hidden) RENTER
  reviews, always RECOMPUTED (never +1/−1). Catalog `sort=rating`, `min_rating`. Admin hide/unhide with reason (audited).
- Disputes (`modules/disputes`, TZ 11.4/16.5): one per booking. `OPEN_RULES[(status, party)]` → allowed categories
  (renter at READY_FOR_HANDOVER/ACTIVE, host at ACTIVE — NOT_RETURNED only after end_date — and RETURN_PENDING;
  `/report-damage` = DAMAGE shortcut). Booking → DISPUTED (never auto-closes), held deposit → DISPUTED. Evidence (note
  and/or photo, both parties, ≤10 photos each, closed after resolution). Admin must `take` (UNDER_REVIEW, assigned)
  then `resolve`: booking → COMPLETED (completed_at = now, reviews open) or REFUND_PENDING (optional partial
  `refund_amount`); deposit → RELEASE_PENDING
  or CLAIMED (awarded ≤ deposit). `dispute_events` = decision history; audit log too. Evidence photos → private in prod.
- Notifications (`modules/notifications`, TZ 15): in-app `notifications` table written in the SAME transaction as the
  change (outbox: the Telegram worker reads it, see below). Booking notifications come from `_transition()` and
  `create()` via `TEMPLATES[status]`; the actor is never notified. Reminders (start tomorrow, return today, late —
  daily) in `send_reminders`, idempotent via UNIQUE `dedupe_key`. Pushed over the chat WebSocket
  (`{"type":"notification"}`) from a SQLAlchemy `after_commit` hook; `after_rollback` drops pending pushes (matters for
  Payme's rollback-then-log-then-commit). Cron: `python -m app.cli tick` (expiry + review publishing + reminders).
- Admin API (TZ 16, 19.10): users/roles/audit (stage 3) + `admin/operations.py`: `GET /admin/dashboard?date_from&date_to`
  — money from the LEDGER (GMV = sum PROVIDER_CLEARING, commission = −PLATFORM_REVENUE, refunds = negative clearing),
  dates in Tashkent time; `/admin/bookings` (status, user_id as either party, listing, dates) + detail with payments and
  dispute_id; `/admin/payments` + detail with every provider request/response; `/admin/message-reports` queue (only
  the reported message, not the whole chat) + resolve (audited). Listing `HIDDEN` status: admin hide (reason shown to
  host in rejection_reason) / unhide → ACTIVE; public checks use `status == ACTIVE`, so hidden drops out everywhere;
  existing bookings continue. Manual refund `POST /admin/bookings/{id}/mark-refunded {reference}`
  (`payments/refunds.py`): REFUND_PENDING → REFUNDED, reversing ledger group, payment.status REFUNDED but Payme
  `provider_state` untouched, audit + renter notification. Not done: commission settings in DB (config only), CMS.
- Security (stage 15): only `listings/` keys are public (`/media/listings`); every other key's `url()` is an HMAC-signed,
  1h `/api/v1/files/<key>?exp&sig` link (key derived from JWT_SECRET for this purpose only) — S3 later = presigned.
  WebSockets re-check their session every `ws_session_check_seconds` and close 4401 (covers all 5 revocation paths).
  `core/middleware.py`: security headers (HSTS only in production) + Content-Length limit (`max_request_mb`, 413).
  CORS = `cors_origins` only. No /docs in production. `pytest-timeout` 60s.
- OTP abuse limits (LAUNCH P0-3): `send_otp` counts per IP (`otp_requests_per_ip`, 30/h) BEFORE the user lookup, so
  404/409 answers (phone enumeration) count too → 429 OTP_IP_LIMIT. Keys go through `client_ip_key()` (IPv6 = /64).
  Paid SMS (`sms_provider=eskiz`) also spend a site-wide daily budget (`sms_daily_limit`, 500, UTC day): at 80% and when
  exhausted `notifications.notify_admins()` alerts active admins once each (the atomic counter value is the dedupe);
  over budget → bot link if the bot is configured, else 503 SMS_UNAVAILABLE.
- Redis is optional (`REDIS_URL`): `core/ratelimit.py` (memory or Redis INCR+EXPIRE) on password login per phone and
  per IP; `ChatHub` publishes via Redis channel and each worker `listen()`s (lifespan). Tests use fakeredis.
  The client IP is `request.client.host` — never trust X-Forwarded-For in code; uvicorn `--proxy-headers` + nginx
  overwriting the header give the real IP.
- SMS: `SMS_PROVIDER=console|eskiz`; `EskizSmsSender` (token cached, one re-login on 401, errors → 503, never logs
  phone or code). Eskiz needs an approved template matching `auth/otp.py` `SMS_TEXT`. Optional since Telegram.
- Telegram bot (`modules/telegram`, owner decision D7, 2026-12-23): OTP codes AND notifications go to the bot
  (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_USERNAME`; the token is a secret — never commit, log or echo it; the httpx logger
  is silenced because the token is in the URL). A phone is linked only via the bot's request_contact button with
  `contact.user_id == from.id` (proof of ownership; forwarded contacts refused) → `telegram_links` (phone UNIQUE,
  chat_id UNIQUE, relinking moves both). OTP channel (`AuthService._deliver_otp`): linked → Telegram; else SMS if Eskiz
  is configured or there is no bot; else `telegram_link` (NOTHING is sent — `send-otp` returns `telegram_url`, the site
  shows "open the bot", and sharing the contact issues a FRESH code for the latest pending purpose, because codes are
  stored only as hashes). Dev/test with the console provider also prints that code; production never logs it.
  403 from Telegram = user blocked the bot → link deleted. Other Telegram errors on OTP → 503 OTP_UNAVAILABLE.
  Worker `python -m app.cli telegram-bot` (compose service `telegram`, EXACTLY ONE instance: long polling, no webhook,
  no inbound port): getUpdates loop + outbox loop every 3 s. Outbox claim = `FOR UPDATE SKIP LOCKED`, set
  `notifications.telegram_sent_at`, commit, then send (at-most-once; transient errors reset it to NULL). Only
  notifications created after `linked_at` and within 24 h are sent. Text is HTML-escaped; https links get an inline
  button, http (local) links go in the text. `GET/DELETE /users/me/telegram` for the account page.
  Tests: `FakeTelegram` via `app.dependency_overrides[get_telegram]` (`tests/test_telegram.py`).
- `Settings._production_is_safe`: production refuses to start without Redis, an OTP channel (Telegram bot or Eskiz), real Payme, https URLs, non-local
  CORS/DB. Alembic `fileConfig(disable_existing_loggers=False)` — otherwise in-process migrations silence app loggers.
- Deploy: `backend/Dockerfile` (multi-stage, non-root), `frontend/Dockerfile` (Next `output: "standalone"`, non-root,
  build arg SITE_URL), `docker-compose.prod.yml` (postgres, redis, migrate one-shot, api 2 workers, scheduler running
  `cli tick` every 5 min, telegram = the bot worker (one instance), web = Next.js with API_ORIGIN=http://api:8000 + TRUST_PROXY_HEADERS=true, nginx),
  `infra/nginx/nginx.conf` (TLS, 90m body; `/api/v1/` + WebSocket → api, everything else incl. the BFF `/api/auth/*`
  and `/api/backend/*` → web with `proxy_buffering off` for streaming and HSTS; /media/listings only from disk),
  `.env.production.example`, `docs/DEPLOY.md`. requirements.txt = production only,
  requirements-dev.txt = tests. NOT YET BUILT: no Docker on the dev machine — first deploy on a staging server.
**Frontend:** F0 (foundation), F1 (auth, account page), F2 (catalog, listing page, FAQ/terms/privacy), F3 (booking
widget, my bookings, booking page, Payme redirect), F4 (host panel, listing wizard, photos, calendar blocks), F5 (handover/return records, deposit
status, disputes with evidence), F6 (chat with images/receipts/reports, notifications bell + page, realtime WebSocket),
F7 (reviews on bookings, ratings on listing/host/renter), F8 (admin panel: dashboard, users, listing/review moderation,
chat reports, bookings, payments, disputes) done, F9a (sitemap/robots/hreflang, CSP with nonce), F9b (frontend Docker
service + nginx routing), F9c (accessibility), F9d (Playwright e2e) — all frontend stages done, see docs/ROADMAP.md.
**Next: `docs/LAUNCH.md`** — the production-readiness plan (2026-12-23). NOT release-ready yet; do not propose
develop → main before its P0 code items, staging/infra, QA and legal steps are done. P0 code: Payme fiscal `detail`,
contact/about pages, account deletion. Done: cancellation after payment (P0-1, D2), manual host payouts (P0-2, D3), Telegram bot (P0-4, D7),
OTP limits (P0-3). Business numbers (refund %, payout timing, legal form) are the owner's decisions (LAUNCH.md §0).

Locations reference data lives in `app/modules/locations/data.py`; load it with `python -m app.cli seed-locations`
(idempotent, never deletes, keeps `is_active`). Tests that need it use the `seeded` fixture pattern in `tests/test_locations.py`.

Open items:
- In dev, OTP codes print to the uvicorn console as `[DEV SMS]` (also for phones not yet linked to the bot).
- Host identity verification (`verification_requests`): reuse `Storage` with a private prefix (signed URLs already work).
- S3 storage, email notifications, monitoring (Sentry), commission settings in DB, CMS.
- Early return should release the remaining busy days.
- The pip-based `pgserver` Postgres has no contrib extensions (btree_gist, pg_trgm). Don't design features that require them
  unless the owner sets up Docker on every machine.
