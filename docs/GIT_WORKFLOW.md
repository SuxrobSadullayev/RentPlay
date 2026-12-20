# Git ish tartibi

## Branch'lar

```
main        ← PRODUCTION. Faqat tayyor, test qilingan, ishlab turgan versiya
  ▲
develop     ← Integratsiya. Barcha bo'limlar shu yerda birlashadi; main'dan biroz oldinda
  ▲
  ├── backend    ← FastAPI API (backend/)
  ├── frontend   ← Next.js sayt (frontend/)
  ├── ui-ux      ← dizayn, maketlar, dizayn tizimi (design/)
  └── devops     ← Docker, CI/CD, deploy, Nginx (infra/, .github/)
```

## Qoidalar

1. **Kundalik ish faqat bo'lim branch'ida.** Backend kodi `backend` branch'ida yoziladi va h.k.
2. **Bo'lim → develop**: bosqich tugab, barcha testlar o'tganda (masalan, ROADMAP'dagi
   bitta bosqich). Shundan keyin `develop` loyihaning hozirgi umumiy holatini ko'rsatadi.
3. **develop → main**: faqat reliz paytida — hamma narsa birga ishlab turganda.
   `main`'ga to'g'ridan-to'g'ri commit qilinmaydi.
4. **develop → bo'lim**: boshqa bo'limdagi yangiliklar kerak bo'lsa (masalan, frontend
   yangi API'ni ishlatishi uchun), `develop` bo'lim branch'iga merge qilinadi.
5. Har bir commit xabari nima va nima uchun o'zgarganini aytadi.

## Buyruqlar

```bash
# Bo'limda ishlash
git switch backend
git add -A && git commit -m "Listings: create/update endpoints"
git push

# Bosqich tayyor -> develop
git switch develop
git merge --no-ff backend -m "Merge backend: listings stage"
git push

# Reliz -> main
git switch main
git merge --no-ff develop -m "Release v0.1.0"
git tag v0.1.0 && git push --tags && git push
```

`--no-ff` merge'ni alohida commit qilib qoldiradi: tarixda "backend qachon develop'ga
qo'shilgan" aniq ko'rinadi.
