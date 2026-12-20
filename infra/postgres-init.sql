-- Konteyner birinchi marta yaratilganda bir marta bajariladi.
CREATE DATABASE rentplay_test;
-- btree_gist: bron sanalari to'qnashuvini DB darajasida taqiqlash uchun (8-bosqich).
CREATE EXTENSION IF NOT EXISTS btree_gist;
\c rentplay_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
