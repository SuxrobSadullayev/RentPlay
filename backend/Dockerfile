# RentPlay API — production image.
#   docker build -t rentplay-api backend/
#
# Ikki bosqich (multi-stage): 1-bosqichda kutubxonalar yig'iladi (kompilyator kerak bo'lishi mumkin),
# 2-bosqichga faqat tayyor natija o'tadi — image kichik, unda kompilyator va keraksiz vositalar yo'q.

FROM python:3.12-slim AS builder
WORKDIR /build
COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=builder /install /usr/local
COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app

# Root bo'lmagan foydalanuvchi: ilovada zaiflik topilsa ham, hujumchi konteynerda root bo'lmaydi.
RUN useradd --create-home --uid 10001 app && mkdir -p /app/media && chown app:app /app/media
USER app

EXPOSE 8000
# --proxy-headers: haqiqiy mijoz IP'si nginx'ning X-Forwarded-For sarlavhasidan olinadi (rate limit va audit uchun).
# Bunga faqat nginx'dan ishoniladi: API porti tashqariga ochilmaydi (docker-compose.prod.yml).
# --workers 2: Redis bo'lgani uchun xavfsiz (rate limit va chat hub worker'lar orasida umumiy).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
