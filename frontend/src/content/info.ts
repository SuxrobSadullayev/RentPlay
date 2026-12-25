import type { Locale } from "@/i18n/config";

/**
 * Ma'lumot sahifalarining uzun matnlari (FAQ, shartlar, maxfiylik). Lug'atlardan alohida, chunki ular
 * interfeys yozuvlari emas, hujjat. Matn platformaning AMALDAGI qoidalarini tushuntiradi (backend bilan bir xil:
 * 10% komissiya, depozit, bekor qilish, kontaktlarni yashirish) — qoida o'zgarsa, shu yer ham yangilanadi.
 * Bekor qilish foizlari (100/50/0) backend sozlamasidagi `cancellation_policy`ning hozirgi qiymati.
 * Yakuniy yuridik tahrirni ishga tushirishdan oldin egasi yurist bilan qo'shadi.
 */

export type QA = { q: string; a: string };
export type DocSection = { title: string; body: string[] };

export const INFO_UPDATED = "2026-12-25";

const faq: Record<Locale, QA[]> = {
  uz: [
    { q: "RentPlay qanday ishlaydi?", a: "Konsol egalari (hostlar) PlayStation'larini e'lon qiladi. Siz katalogdan shahar, model va sana bo'yicha mos konsolni topasiz, bron so'rovi yuborasiz. Egasi tasdiqlagach, to'lovni platforma orqali qilasiz va konsolni kelishilgan kuni olasiz." },
    { q: "To'lov qanday qilinadi?", a: "Egasi bron so'rovini tasdiqlagach, ijara narxi va (bo'lsa) yetkazib berish narxi Payme orqali onlayn to'lanadi. To'lov tasdiqlangandan keyingina bron \"to'langan\" holatiga o'tadi." },
    { q: "Depozit nima va qachon qaytariladi?", a: "Depozit — konsol shikastlanishi yoki qaytarilmasligiga qarshi kafolat summasi. Uning miqdori e'londa ko'rsatiladi va konsolni olayotganda egasiga beriladi. Konsol yaxshi holatda qaytarilgach, depozit sizga qaytariladi; kelishmovchilik bo'lsa, masalani platforma administratori ko'rib chiqadi." },
    { q: "Egasining telefon raqami va manzilini qachon ko'raman?", a: "Xavfsizlik uchun egasining telefon raqami va aniq manzili faqat bron to'langanidan keyin ko'rsatiladi. Undan oldin chatda telefon raqami yoki havolalar yozilsa, ular avtomatik yashiriladi." },
    { q: "Bronni bekor qilsa bo'ladimi?", a: "Ha. To'lovgacha bronni istalgan vaqtda bepul bekor qilasiz. To'lovdan keyin ham, konsol topshirilguncha bekor qilish mumkin: ijara boshlanishiga 2 kun yoki undan ko'p qolgan bo'lsa, to'lov 100% qaytadi, 1 kun qolgan bo'lsa — 50%, boshlanish kunida esa qaytarilmaydi. Aniq sanalar bron qilishdan oldin, aniq summa esa bekor qilishni tasdiqlashdan oldin ko'rsatiladi. Egasi 24 soat ichida javob bermasa yoki to'lov 12 soat ichida qilinmasa, bron avtomatik yopiladi va kunlar bo'shatiladi." },
    { q: "Egasi bronni bekor qilsa yoki konsolni topshirmasa-chi?", a: "Ikkala holatda ham to'lov 100% qaytariladi. Konsol topshirilgani boshlanish kuni oxirigacha qayd etilmasa, bron avtomatik yopiladi. Shuning uchun egasi kelmasa, bronni o'zingiz bekor qilmang: boshlanish kunida bekor qilingan bronning puli qaytarilmaydi." },
    { q: "Pul qanday qaytariladi?", a: "Pulni platforma administratsiyasi yuboradi. Bron sahifasida qaytariladigan summa va holat ko'rinadi: avval \"Pul qaytarilmoqda\", pul yuborilgach — \"Pul qaytarildi\". Yuborilganda sizga bildirishnoma ham keladi." },
    { q: "Konsolni olish va qaytarishda nima qilinadi?", a: "Topshirishda konsolning holati suratga olinadi va tekshiruv ro'yxati to'ldiriladi (dalolatnoma). Qaytarishda ham xuddi shunday — ikkala holat solishtiriladi. Bu ikkala tomonni ham nohaq da'volardan himoya qiladi." },
    { q: "Muammo chiqsa nima qilaman?", a: "Konsol buzuq bo'lsa, qaytarilmasa yoki shikastlangan bo'lsa, bron sahifasidan nizo ochasiz va dalillar (surat, izoh) qo'shasiz. Administrator ikkala tomonni eshitib qaror chiqaradi." },
    { q: "Ijarachi konsolni olishga kelmasa, nima qilaman?", a: "Boshlanish kuni bron sahifasida \"Ijarachi kelmadi\" tugmasini bosib, nima bo'lganini yozing. Administrator ikkala tomonni eshitib qaror chiqaradi: ijarachi kelmagan deb topilsa, to'lov komissiya ayirilgan holda sizga o'tadi. Kun oxirigacha topshirishni ham, kelmaganini ham qayd etmasangiz, pul ijarachiga avtomatik to'liq qaytariladi." },
    { q: "Konsolimni qanday ijaraga beraman?", a: "Ro'yxatdan o'ting, \"Ijaraga berish\" bo'limida e'lon yarating: model, holat, rasmlar, narx va bo'sh kunlar. E'lon moderatsiyadan o'tgach katalogda ko'rinadi. Har bir bron so'rovini o'zingiz tasdiqlaysiz." },
    { q: "Ijara pulini qachon va qanday olaman?", a: "Ijara yakunlangandan 2 kun keyin pul kartangizga o'tkaziladi, eng kam summa yo'q. Kartani \"Host paneli → Daromad va karta\" sahifasida kiritasiz. O'sha yerda har bir bron puli qaysi bosqichda ekani ham ko'rinadi." },
    { q: "Platforma qancha komissiya oladi?", a: "Ijaraga beruvchining ijara tushumidan 10% platforma komissiyasi ushlanadi. To'langan bron bekor qilinib, pulning bir qismi egasiga qolsa, komissiya ham shu qismga mutanosib kamayadi. Ijarachi uchun qo'shimcha yashirin to'lov yo'q: bron qilishdan oldin to'lanadigan summa to'liq ko'rsatiladi." },
  ],
  ru: [
    { q: "Как работает RentPlay?", a: "Владельцы консолей (хосты) размещают свои PlayStation. Вы находите подходящую консоль в каталоге по городу, модели и датам и отправляете запрос на бронь. После подтверждения владельцем оплачиваете через платформу и получаете консоль в согласованный день." },
    { q: "Как происходит оплата?", a: "После того как владелец подтвердит бронь, стоимость аренды и (если есть) доставки оплачивается онлайн через Payme. Бронь становится «оплаченной» только после подтверждения платежа." },
    { q: "Что такое залог и когда его возвращают?", a: "Залог — это гарантия на случай повреждения или невозврата консоли. Его сумма указана в объявлении, он передаётся владельцу при получении консоли. Когда консоль возвращена в хорошем состоянии, залог возвращается вам; при разногласиях вопрос рассматривает администратор платформы." },
    { q: "Когда я увижу телефон и адрес владельца?", a: "В целях безопасности телефон и точный адрес владельца показываются только после оплаты брони. До этого номера телефонов и ссылки в чате автоматически скрываются." },
    { q: "Можно ли отменить бронь?", a: "Да. До оплаты бронь можно отменить бесплатно в любое время. После оплаты отмена тоже возможна, пока консоль не передана: если до начала аренды 2 дня и больше, возвращается 100% оплаты, если 1 день — 50%, в день начала деньги не возвращаются. Точные даты показываются до бронирования, а точная сумма — перед подтверждением отмены. Если владелец не ответит за 24 часа или оплата не поступит за 12 часов, бронь закрывается автоматически, а дни освобождаются." },
    { q: "Что если владелец отменит бронь или не передаст консоль?", a: "В обоих случаях возвращается 100% оплаты. Если передача консоли не отмечена до конца дня начала, бронь закрывается автоматически. Поэтому, если владелец не пришёл, не отменяйте бронь сами: при отмене в день начала деньги не возвращаются." },
    { q: "Как возвращаются деньги?", a: "Деньги отправляет администрация платформы. На странице брони видны сумма и статус: сначала «Возврат денег», после отправки — «Деньги возвращены». Когда деньги отправят, вам также придёт уведомление." },
    { q: "Что происходит при получении и возврате консоли?", a: "При передаче состояние консоли фотографируется и заполняется чек-лист (акт). При возврате — так же, и оба состояния сравниваются. Это защищает обе стороны от необоснованных претензий." },
    { q: "Что делать, если возникла проблема?", a: "Если консоль неисправна, не возвращена или повреждена, откройте спор на странице брони и добавьте доказательства (фото, комментарий). Администратор выслушает обе стороны и примет решение." },
    { q: "Что делать, если арендатор не пришёл за консолью?", a: "В день начала нажмите на странице брони кнопку «Арендатор не пришёл» и опишите, что произошло. Администратор выслушает обе стороны: если подтвердится, что арендатор не пришёл, оплата за вычетом комиссии перейдёт вам. Если до конца дня не отметить ни передачу, ни неявку, деньги автоматически полностью вернутся арендатору." },
    { q: "Как сдать свою консоль?", a: "Зарегистрируйтесь и создайте объявление в разделе «Сдать в аренду»: модель, состояние, фото, цена и свободные дни. После модерации объявление появится в каталоге. Каждую бронь вы подтверждаете сами." },
    { q: "Когда и как я получу деньги за аренду?", a: "Деньги переводятся на вашу карту через 2 дня после завершения аренды, минимальной суммы нет. Карту укажите на странице «Панель арендодателя → Доход и карта». Там же видно, на каком этапе деньги за каждую бронь." },
    { q: "Какую комиссию берёт платформа?", a: "С дохода арендодателя за аренду удерживается комиссия платформы 10%. Если оплаченная бронь отменена и часть денег остаётся владельцу, комиссия уменьшается пропорционально этой части. Для арендатора скрытых платежей нет: сумма к оплате полностью показывается до бронирования." },
  ],
};

const terms: Record<Locale, DocSection[]> = {
  uz: [
    { title: "1. Umumiy qoidalar", body: ["RentPlay — PlayStation konsollarini ijaraga beruvchilar (hostlar) va ijarachilarni bog'laydigan onlayn platforma. Platforma konsollarning egasi emas; ijara shartnomasi host va ijarachi o'rtasida tuziladi.", "Ro'yxatdan o'tish orqali siz ushbu shartlarga rozilik bildirasiz."] },
    { title: "2. Hisob va xavfsizlik", body: ["Har bir foydalanuvchi bitta hisobga ega bo'ladi va telefon raqamini tasdiqlash kodi orqali tasdiqlaydi (Telegram bot yoki SMS).", "Hisobingiz orqali qilingan harakatlar uchun o'zingiz javobgarsiz. Parol va tasdiqlash kodlarini hech kimga bermang; shubhali faollikni sezsangiz, hisob sahifasidan boshqa qurilmalardagi seanslarni yakunlang."] },
    { title: "3. E'lonlar", body: ["Host faqat o'ziga tegishli va ishlaydigan konsolni e'lon qiladi, uning holati, komplektatsiyasi va rasmlarini to'g'ri ko'rsatadi.", "E'lonlar moderatsiyadan o'tadi. Qoidalarga zid yoki chalg'ituvchi e'lonlar rad etilishi yoki yashirilishi mumkin."] },
    { title: "4. Bron va to'lov", body: ["Bron so'rovini host 24 soat ichida tasdiqlaydi yoki rad etadi. Tasdiqlangandan keyin ijarachi 12 soat ichida to'lovni amalga oshiradi.", "Narx platforma serverida hisoblanadi va to'lovdan oldin to'liq ko'rsatiladi. To'lov Payme orqali qabul qilinadi; bron faqat to'lov tasdiqlangach to'langan hisoblanadi.", "Platforma hostning ijara tushumidan 10% komissiya ushlab qoladi."] },
    { title: "5. Bekor qilish", body: [
      "To'lovdan oldin bronni ikkala tomon ham bepul bekor qilishi mumkin. Muddatida javob berilmagan yoki to'lanmagan bronlar avtomatik yopiladi.",
      "To'langan bronni konsol topshirilguncha bekor qilish mumkin. Ijarachi bekor qilsa, to'langan summadan: ijara boshlanishiga 2 kun yoki undan ko'p qolganda — 100%, 1 kun qolganda — 50% qaytariladi, boshlanish kunida — qaytarilmaydi. Kunlar Toshkent vaqti bilan hisoblanadi.",
      "Host bekor qilsa, ijarachiga to'lov 100% qaytariladi. Konsol topshirilgani boshlanish kuni oxirigacha qayd etilmasa, bron avtomatik yopiladi va to'lov ijarachiga 100% qaytariladi.",
      "Ijarachiga qaytarilmagan qism hostga o'tadi, undan platforma komissiyasi mutanosib ravishda ushlanadi.",
      "Har bir bronga u yaratilgan paytda ko'rsatilgan bekor qilish shartlari qo'llanadi, keyingi o'zgarishlar unga ta'sir qilmaydi. Pulni ijarachiga platforma administratsiyasi yuboradi, holat bron sahifasida ko'rinadi.",
    ] },
    { title: "6. Depozit, topshirish va qaytarish", body: ["Depozit miqdori e'londa ko'rsatiladi va konsolni olishda hostga beriladi. Konsol kelishilgan holatda qaytarilgach, depozit ijarachiga qaytariladi.", "Topshirish va qaytarishda konsol holati suratlar va tekshiruv ro'yxati bilan qayd etiladi. Ijarachi konsolni ehtiyotkorlik bilan ishlatadi va belgilangan kunda qaytaradi."] },
    { title: "7. Nizolar", body: ["Kelishmovchilik bo'lsa, tomonlar bron sahifasi orqali nizo ochadi va dalillar taqdim etadi. Administrator ikkala tomon dalillarini ko'rib, qaror qabul qiladi.", "Ijarachi konsolni olishga kelmasa, host bu haqda boshlanish kuni oxirigacha bron sahifasida xabar beradi. Administrator ijarachi kelmagan deb topsa, to'lov hostga o'tadi, aks holda ijarachiga to'liq yoki qisman qaytariladi."] },
    { title: "8. Taqiqlangan harakatlar", body: ["Platformadan tashqarida to'lov talab qilish, aldash, birovning konsolini e'lon qilish, haqoratli xabarlar yuborish va spam taqiqlanadi. Bunday holatlarda hisob bloklanishi mumkin."] },
  ],
  ru: [
    { title: "1. Общие положения", body: ["RentPlay — онлайн-платформа, которая соединяет владельцев консолей PlayStation (хостов) и арендаторов. Платформа не является владельцем консолей; договор аренды заключается между хостом и арендатором.", "Регистрируясь, вы соглашаетесь с этими условиями."] },
    { title: "2. Аккаунт и безопасность", body: ["У каждого пользователя один аккаунт; номер телефона подтверждается кодом (через Telegram-бот или SMS).", "Вы отвечаете за действия, совершённые через ваш аккаунт. Никому не сообщайте пароль и коды подтверждения; при подозрительной активности завершите сеансы на других устройствах на странице аккаунта."] },
    { title: "3. Объявления", body: ["Хост размещает только принадлежащую ему исправную консоль и правдиво указывает её состояние, комплектацию и фото.", "Объявления проходят модерацию. Нарушающие правила или вводящие в заблуждение объявления могут быть отклонены или скрыты."] },
    { title: "4. Бронирование и оплата", body: ["Хост подтверждает или отклоняет запрос на бронь в течение 24 часов. После подтверждения арендатор оплачивает бронь в течение 12 часов.", "Цена рассчитывается на сервере платформы и полностью показывается до оплаты. Оплата принимается через Payme; бронь считается оплаченной только после подтверждения платежа.", "Платформа удерживает комиссию 10% с дохода хоста за аренду."] },
    { title: "5. Отмена", body: [
      "До оплаты бронь может бесплатно отменить любая из сторон. Брони без ответа или без оплаты в срок закрываются автоматически.",
      "Оплаченную бронь можно отменить, пока консоль не передана. Если отменяет арендатор, возвращается: за 2 дня и больше до начала аренды — 100% оплаты, за 1 день — 50%, в день начала деньги не возвращаются. Дни считаются по ташкентскому времени.",
      "Если отменяет хост, арендатору возвращается 100% оплаты. Если передача консоли не отмечена до конца дня начала, бронь закрывается автоматически и арендатору возвращается 100% оплаты.",
      "Часть оплаты, которая не возвращается арендатору, переходит хосту; комиссия платформы удерживается с неё пропорционально.",
      "К каждой брони применяются условия отмены, показанные при её создании, последующие изменения на неё не влияют. Деньги арендатору отправляет администрация платформы, статус виден на странице брони.",
    ] },
    { title: "6. Залог, передача и возврат", body: ["Сумма залога указана в объявлении, залог передаётся хосту при получении консоли. После возврата консоли в оговорённом состоянии залог возвращается арендатору.", "При передаче и возврате состояние консоли фиксируется фотографиями и чек-листом. Арендатор бережно пользуется консолью и возвращает её в назначенный день."] },
    { title: "7. Споры", body: ["При разногласиях стороны открывают спор на странице брони и предоставляют доказательства. Администратор рассматривает доводы обеих сторон и принимает решение.", "Если арендатор не пришёл за консолью, хост сообщает об этом на странице брони до конца дня начала. Если администратор подтвердит неявку, оплата переходит хосту, иначе полностью или частично возвращается арендатору."] },
    { title: "8. Запрещённые действия", body: ["Запрещены требования оплаты вне платформы, обман, размещение чужих консолей, оскорбления и спам. В таких случаях аккаунт может быть заблокирован."] },
  ],
};

const privacy: Record<Locale, DocSection[]> = {
  uz: [
    { title: "1. Qanday ma'lumotlarni yig'amiz", body: ["Ro'yxatdan o'tishda: ism, familiya va telefon raqami. E'lon va bronlarda: konsol ma'lumotlari, rasmlar, sanalar, topshirish dalolatnomalari, chat xabarlari va sharhlar.", "Xavfsizlik uchun: kirish vaqti, qurilma turi (brauzer) va IP manzil — faol seanslar ro'yxati va kirish urinishlarini cheklash uchun.", "Ijaraga beruvchidan: ijara pulini o'tkazish uchun karta raqami va karta egasining ismi. To'liq raqamni faqat administrator ko'radi; CVV va amal qilish muddati so'ralmaydi."] },
    { title: "2. Ma'lumotlardan qanday foydalanamiz", body: ["Hisobingizni yuritish, bronlarni bajarish, to'lovlarni qayd etish, nizolarni hal qilish va platforma xavfsizligini ta'minlash uchun. Ma'lumotlaringizni reklama maqsadida sotmaymiz."] },
    { title: "3. Boshqa foydalanuvchilar nimani ko'radi", body: ["Ochiq sahifalarda faqat ismingiz, familiyangizning bosh harfi va platformaga qo'shilgan sana ko'rinadi.", "Telefon raqami va aniq manzil faqat to'langan bron ishtirokchilariga ko'rsatiladi. E'londagi olib ketish manzili ochiq sahifalarda hech qachon ko'rsatilmaydi."] },
    { title: "4. Rasmlar", body: ["Yuklangan rasmlardan joylashuv (GPS) va boshqa EXIF ma'lumotlari avtomatik o'chiriladi. Dalolatnoma, chat va nizo rasmlari faqat bron ishtirokchilari va administratorlarga vaqtinchalik himoyalangan havola orqali ochiladi."] },
    { title: "5. Uchinchi tomonlar", body: ["Ijara to'lovi Payme orqali amalga oshiriladi — ijarachining karta ma'lumotlari bizga kelmaydi.", "Tasdiqlash kodlari va bron xabarnomalari Telegram bot orqali yuboriladi: botda raqamingizni o'zingiz yuborganingizda Telegram chat identifikatori telefon raqamingizga bog'lab saqlanadi. Bog'lanishni hisob sahifasidan istalgan vaqtda uzishingiz mumkin. Telegram ishlatilmasa, kodlar SMS provayder orqali yuboriladi."] },
    { title: "6. Cookie fayllar", body: ["Faqat zarur cookie'lardan foydalanamiz: hisobga kirish holati (himoyalangan, JavaScript o'qiy olmaydigan cookie) va tanlangan til. Kuzatuv yoki reklama cookie'lari ishlatilmaydi."] },
    { title: "7. Administrator kirishi", body: ["Administrator chat yozishmalarini faqat shikoyat yoki nizo bo'yicha, sababini ko'rsatgan holda ko'ra oladi; har bir bunday kirish jurnalga yoziladi."] },
  ],
  ru: [
    { title: "1. Какие данные мы собираем", body: ["При регистрации: имя, фамилию и номер телефона. В объявлениях и бронях: данные консоли, фото, даты, акты передачи, сообщения чата и отзывы.", "Для безопасности: время входа, тип устройства (браузер) и IP-адрес — для списка активных сеансов и ограничения попыток входа.", "От арендодателя: номер карты и имя её владельца, чтобы перевести деньги за аренду. Полный номер видит только администратор; CVV и срок действия не запрашиваются."] },
    { title: "2. Как мы используем данные", body: ["Для ведения аккаунта, исполнения броней, учёта платежей, разрешения споров и обеспечения безопасности платформы. Мы не продаём ваши данные в рекламных целях."] },
    { title: "3. Что видят другие пользователи", body: ["На открытых страницах видны только ваше имя, первая буква фамилии и дата регистрации.", "Телефон и точный адрес показываются только участникам оплаченной брони. Адрес самовывоза из объявления никогда не показывается на открытых страницах."] },
    { title: "4. Фотографии", body: ["Из загруженных фото автоматически удаляются геолокация (GPS) и другие EXIF-данные. Фото актов, чата и споров открываются только участникам брони и администраторам по временной защищённой ссылке."] },
    { title: "5. Третьи стороны", body: ["Оплата аренды проходит через Payme — данные карты арендатора к нам не попадают.", "Коды подтверждения и уведомления о бронях отправляются через Telegram-бот: когда вы сами отправляете боту свой номер, мы сохраняем идентификатор чата Telegram, привязанный к номеру. Отвязать его можно в любое время на странице аккаунта. Без Telegram коды отправляются через SMS-провайдера."] },
    { title: "6. Файлы cookie", body: ["Мы используем только необходимые cookie: состояние входа (защищённый cookie, недоступный JavaScript) и выбранный язык. Отслеживающие и рекламные cookie не используются."] },
    { title: "7. Доступ администратора", body: ["Администратор может просматривать переписку только по жалобе или спору с указанием причины; каждый такой доступ записывается в журнал."] },
  ],
};

export const infoContent = { faq, terms, privacy };
