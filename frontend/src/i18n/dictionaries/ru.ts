import type { Dictionary } from "./uz";

/** Ruscha matnlar. `Dictionary` turi kalitlar uz.ts bilan bir xil bo'lishini majburlaydi. */
const ru: Dictionary = {
  meta: {
    siteName: "RentPlay",
    title: "RentPlay — аренда PlayStation",
    description:
      "Арендуйте PlayStation 4 и PlayStation 5 в своём городе на удобный срок или сдавайте свою консоль и зарабатывайте.",
  },
  nav: {
    home: "Главная",
    catalog: "Каталог",
    howItWorks: "Как это работает?",
    becomeHost: "Сдать в аренду",
    login: "Войти",
    register: "Регистрация",
    menu: "Меню",
    language: "Язык",
    mainNavigation: "Главное меню",
  },
  home: {
    heroTitle: "Арендуй PlayStation. Начни играть!",
    heroSubtitle: "Найди нужную PlayStation в своём городе и арендуй на удобный срок.",
    findConsole: "Найти PlayStation",
    startHosting: "Начать сдавать",
    categoriesTitle: "Модели консолей",
    howItWorksTitle: "Как это работает?",
    steps: {
      find: { title: "Найдите консоль", text: "Выберите объявление по городу, модели и датам." },
      book: { title: "Забронируйте и оплатите", text: "После подтверждения владельцем оплатите через Payme." },
      play: { title: "Получите и играйте", text: "Получите консоль по акту передачи." },
    },
    hostTitle: "Пусть ваша PlayStation приносит доход!",
    hostText: "Разместите объявление, сами подтверждайте брони и получайте оплату через платформу.",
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
    tagline: "Маркетплейс аренды PlayStation в Узбекистане.",
    rights: "Все права защищены.",
  },
  notFound: {
    title: "Страница не найдена",
    text: "Страница, которую вы ищете, не существует или была перемещена.",
    back: "На главную",
  },
  errors: {
    generic: "Что-то пошло не так. Попробуйте ещё раз чуть позже.",
    network: "Нет связи с сервером. Проверьте интернет.",
    retry: "Повторить",
  },
};

export default ru;
