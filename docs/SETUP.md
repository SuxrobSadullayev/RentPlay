# Yangi kompyuterda ishni boshlash

## 1. Kerakli dasturlar

| Dastur | Versiya | Tekshirish |
|---|---|---|
| Git | istalgan | `git --version` |
| Python | **3.11 yoki yangiroq** (3.12 tavsiya) | `python3 --version` (Windows: `python --version`) |
| Docker Desktop | istalgan | `docker --version` |

Docker o'rnatib bo'lmasa — 3-qadamdagi "B variant"ga qarang.

## 2. SSH kalit va loyihani yuklab olish

Har bir kompyuterning o'z SSH kaliti bo'ladi — maktab kompyuteridagi kalit noutbukda yo'q.

```bash
# Kalit bormi?
ls ~/.ssh/id_ed25519.pub
# Yo'q bo'lsa — yaratish (hamma savolga Enter):
ssh-keygen -t ed25519 -C "noutbuk"
# Ochiq kalitni ko'rsatish va nusxalash:
cat ~/.ssh/id_ed25519.pub
```

GitHub → **Settings → SSH and GPG keys → New SSH key** → qo'ying. Tekshirish:

```bash
ssh -T git@github.com          # "Hi SuxrobSadullayev!" chiqishi kerak
git clone git@github.com:SuxrobSadullayev/RentPlay.git
cd RentPlay
git config user.name "SuxrobSadullayev"
git config user.email "<GitHub'dagi email'ingiz>"
git switch backend              # kundalik ish shu branch'da
```

## 3. Ma'lumotlar bazasi

**A variant — Docker (tavsiya):**

```bash
docker compose up -d            # PostgreSQL 16, port 5433, rentplay + rentplay_test bazalari
docker compose ps               # "healthy" bo'lishini kuting
```

**B variant — Docker'siz (Linux/macOS):** 4-qadamdan keyin `./scripts/db.sh start`.

## 4. Backend

Linux / macOS:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
python -m app.cli seed-locations   # viloyat/shahar/tuman ro'yxati
pytest                          # 66 passed bo'lishi kerak
uvicorn app.main:app --reload   # http://127.0.0.1:8000/docs
```

Windows (PowerShell):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1      # xato bersa: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements-dev.txt
copy .env.example .env
alembic upgrade head
pytest
uvicorn app.main:app --reload
```

## 5. O'zingizni super admin qilish (ixtiyoriy)

```bash
python -m app.cli create-superadmin --phone +998XXXXXXXXX --first-name Suxrob --last-name Sadullayev
```

## 6. Claude Code bilan davom ettirish

Loyiha papkasida `claude` ni ishga tushiring. U `CLAUDE.md` faylini avtomatik o'qiydi —
loyiha holati, qoidalar va keyingi qadam o'sha yerda yozilgan.

## Tez-tez uchraydigan muammolar

| Belgi | Sabab va yechim |
|---|---|
| `connection refused ... 5433` | Baza ishlamayapti: `docker compose up -d` |
| `jwt_secret Field required` | `.env` yo'q: `cp .env.example .env` (backend papkasida) |
| `ModuleNotFoundError: app` | Buyruqni `backend/` papkasidan va venv faol holda bering |
| Port 5433 band | `docker-compose.yml` va `.env` dagi 5433 ni boshqa portga almashtiring |
