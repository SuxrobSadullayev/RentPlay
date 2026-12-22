# RentPlay

PlayStation 4 / PlayStation 5 konsollarini ijaraga berish va olish uchun
P2P marketplace (O'zbekiston, UZS).

- **Backend:** Python, FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL
- **Frontend:** Next.js 16, TypeScript, Tailwind CSS, shadcn/ui ([frontend/](frontend/README.md))

## Hujjatlar

- [Texnik topshiriq (TZ)](docs/TZ.md)
- [Yo'l xaritasi va ishga tushirish](docs/ROADMAP.md)
- [Git ish tartibi (branch'lar)](docs/GIT_WORKFLOW.md)
- [Yangi kompyuterda o'rnatish](docs/SETUP.md)

## Tez start

```bash
docker compose up -d            # PostgreSQL (Docker'siz: ./scripts/db.sh start)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload   # http://127.0.0.1:8000/docs
```

Batafsil (Windows, SSH kalit, muammolar): [docs/SETUP.md](docs/SETUP.md)
