"""O'zbekiston joylashuvlari: boshlang'ich ma'lumot (seed).

Tuzilma: viloyat → shaharlar → (ixtiyoriy) tumanlar.
Har bir element: (slug, name_uz, name_ru, ...).

Hozircha:
- 14 ta hudud (12 viloyat, Qoraqalpog'iston Respublikasi, Toshkent shahri);
- har bir viloyatning markazi va yirik shaharlari;
- Toshkent shahrining 12 ta tumani (ijara talabining asosiy qismi shu yerda).

Boshqa shaharlarning tumanlari kerak bo'lsa, shu faylga qo'shib,
`python -m app.cli seed-locations` qayta ishga tushiriladi: buyruq
mavjud qatorlarni yangilaydi, yangilarini qo'shadi, hech narsani o'chirmaydi.

Yozuv: rasmiy lotin alifbosi — oʻ, gʻ uchun U+02BB (ʻ) belgisi.
"""

TOSHKENT_DISTRICTS = [
    ("bektemir", "Bektemir tumani", "Бектемирский район"),
    ("chilonzor", "Chilonzor tumani", "Чиланзарский район"),
    ("mirobod", "Mirobod tumani", "Мирабадский район"),
    ("mirzo-ulugbek", "Mirzo Ulugʻbek tumani", "Мирзо-Улугбекский район"),
    ("olmazor", "Olmazor tumani", "Алмазарский район"),
    ("sergeli", "Sergeli tumani", "Сергелийский район"),
    ("shayxontohur", "Shayxontohur tumani", "Шайхантахурский район"),
    ("uchtepa", "Uchtepa tumani", "Учтепинский район"),
    ("yakkasaroy", "Yakkasaroy tumani", "Яккасарайский район"),
    ("yangihayot", "Yangihayot tumani", "Янгихаётский район"),
    ("yashnobod", "Yashnobod tumani", "Яшнабадский район"),
    ("yunusobod", "Yunusobod tumani", "Юнусабадский район"),
]

# (slug, name_uz, name_ru, [(slug, name_uz, name_ru, [tumanlar]), ...])
REGIONS = [
    ("toshkent-shahri", "Toshkent shahri", "город Ташкент", [
        ("toshkent", "Toshkent", "Ташкент", TOSHKENT_DISTRICTS),
    ]),
    ("toshkent-viloyati", "Toshkent viloyati", "Ташкентская область", [
        ("nurafshon", "Nurafshon", "Нурафшан", []),
        ("chirchiq", "Chirchiq", "Чирчик", []),
        ("olmaliq", "Olmaliq", "Алмалык", []),
        ("angren", "Angren", "Ангрен", []),
        ("bekobod", "Bekobod", "Бекабад", []),
        ("ohangaron", "Ohangaron", "Ахангаран", []),
        ("yangiyol", "Yangiyoʻl", "Янгиюль", []),
    ]),
    ("andijon", "Andijon viloyati", "Андижанская область", [
        ("andijon", "Andijon", "Андижан", []),
        ("asaka", "Asaka", "Асака", []),
        ("xonobod", "Xonobod", "Ханабад", []),
        ("shahrixon", "Shahrixon", "Шахрихан", []),
    ]),
    ("buxoro", "Buxoro viloyati", "Бухарская область", [
        ("buxoro", "Buxoro", "Бухара", []),
        ("kogon", "Kogon", "Каган", []),
        ("gijduvon", "Gʻijduvon", "Гиждуван", []),
    ]),
    ("fargona", "Fargʻona viloyati", "Ферганская область", [
        ("fargona", "Fargʻona", "Фергана", []),
        ("qoqon", "Qoʻqon", "Коканд", []),
        ("margilon", "Margʻilon", "Маргилан", []),
        ("quvasoy", "Quvasoy", "Кувасай", []),
    ]),
    ("jizzax", "Jizzax viloyati", "Джизакская область", [
        ("jizzax", "Jizzax", "Джизак", []),
    ]),
    ("xorazm", "Xorazm viloyati", "Хорезмская область", [
        ("urganch", "Urganch", "Ургенч", []),
        ("xiva", "Xiva", "Хива", []),
    ]),
    ("namangan", "Namangan viloyati", "Наманганская область", [
        ("namangan", "Namangan", "Наманган", []),
        ("chust", "Chust", "Чуст", []),
        ("kosonsoy", "Kosonsoy", "Касансай", []),
    ]),
    ("navoiy", "Navoiy viloyati", "Навоийская область", [
        ("navoiy", "Navoiy", "Навои", []),
        ("zarafshon", "Zarafshon", "Зарафшан", []),
    ]),
    ("qashqadaryo", "Qashqadaryo viloyati", "Кашкадарьинская область", [
        ("qarshi", "Qarshi", "Карши", []),
        ("shahrisabz", "Shahrisabz", "Шахрисабз", []),
    ]),
    ("qoraqalpogiston", "Qoraqalpogʻiston Respublikasi", "Республика Каракалпакстан", [
        ("nukus", "Nukus", "Нукус", []),
        ("xojayli", "Xoʻjayli", "Ходжейли", []),
        ("tortkol", "Toʻrtkoʻl", "Турткуль", []),
    ]),
    ("samarqand", "Samarqand viloyati", "Самаркандская область", [
        ("samarqand", "Samarqand", "Самарканд", []),
        ("kattaqorgon", "Kattaqoʻrgʻon", "Каттакурган", []),
        ("urgut", "Urgut", "Ургут", []),
    ]),
    ("sirdaryo", "Sirdaryo viloyati", "Сырдарьинская область", [
        ("guliston", "Guliston", "Гулистан", []),
        ("yangiyer", "Yangiyer", "Янгиер", []),
        ("shirin", "Shirin", "Ширин", []),
    ]),
    ("surxondaryo", "Surxondaryo viloyati", "Сурхандарьинская область", [
        ("termiz", "Termiz", "Термез", []),
        ("denov", "Denov", "Денау", []),
    ]),
]
