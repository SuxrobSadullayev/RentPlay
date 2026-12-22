/**
 * O'zbekcha matnlar — ASOSIY lug'at. Uning shakli (`Dictionary` turi) boshqa
 * tillar uchun namuna: ru.ts da bitta kalit yetishmasa yoki ortiqcha bo'lsa,
 * TypeScript build'ni to'xtatadi. Shunday qilib tarjima "unutilmaydi".
 */
const uz = {
  meta: {
    siteName: "RentPlay",
    title: "RentPlay — PlayStation ijarasi",
    description:
      "O'z shahringizdan PlayStation 4 va PlayStation 5 konsollarini qulay muddatga ijaraga oling yoki o'z konsolingizni ijaraga berib daromad qiling.",
  },
  nav: {
    home: "Bosh sahifa",
    catalog: "Katalog",
    howItWorks: "Qanday ishlaydi?",
    becomeHost: "Ijaraga berish",
    login: "Kirish",
    register: "Ro'yxatdan o'tish",
    menu: "Menyu",
    language: "Til",
    mainNavigation: "Asosiy menyu",
  },
  home: {
    heroTitle: "PlayStation ijaraga ol. O'ynashni boshla!",
    heroSubtitle: "Kerakli PlayStation'ni o'z shahringdan top va qulay muddatga ijaraga ol.",
    findConsole: "PlayStation topish",
    startHosting: "Ijaraga berishni boshlash",
    categoriesTitle: "Konsol modellari",
    howItWorksTitle: "Qanday ishlaydi?",
    steps: {
      find: { title: "Konsolni toping", text: "Shahar, model va sana bo'yicha mos e'lonni tanlang." },
      book: { title: "Bron qiling va to'lang", text: "Egasi tasdiqlagach, Payme orqali xavfsiz to'lang." },
      play: { title: "Oling va o'ynang", text: "Topshirish dalolatnomasi bilan konsolni oling." },
    },
    hostTitle: "PlayStation'ingiz sizga daromad keltirsin!",
    hostText: "E'lon joylang, bron so'rovlarini o'zingiz tasdiqlang, to'lovni platforma orqali oling.",
  },
  consoleModels: {
    PS4: "PlayStation 4",
    PS4_SLIM: "PlayStation 4 Slim",
    PS4_PRO: "PlayStation 4 Pro",
    PS5: "PlayStation 5",
    PS5_DIGITAL: "PlayStation 5 Digital",
    PS5_SLIM: "PlayStation 5 Slim",
    PS5_SLIM_DIGITAL: "PlayStation 5 Slim Digital",
    PS5_PRO: "PlayStation 5 Pro",
  },
  footer: {
    tagline: "O'zbekistondagi PlayStation ijarasi marketpleysi.",
    rights: "Barcha huquqlar himoyalangan.",
  },
  notFound: {
    title: "Sahifa topilmadi",
    text: "Siz izlagan sahifa mavjud emas yoki ko'chirilgan.",
    back: "Bosh sahifaga qaytish",
  },
  errors: {
    generic: "Nimadir xato ketdi. Birozdan keyin qayta urinib ko'ring.",
    network: "Server bilan aloqa yo'q. Internetni tekshiring.",
    retry: "Qayta urinish",
  },
};

export default uz;
export type Dictionary = typeof uz;
