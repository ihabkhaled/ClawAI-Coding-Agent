// The redesigned cards and pickers. One row per message, in the order of `locales`.
const locales = ['ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'ja', 'pt', 'ru', 'th', 'zh'];

const rows = {
  '{0} models':
    '{0} نماذج|{0} Modelle|{0} modelos|{0} مدل|{0} modèles|{0} मॉडल|{0} modelli|{0} モデル|{0} modelos|Моделей: {0}|{0} โมเดล|{0} 个模型',
  'One choice sets both the server and the web app.':
    'اختيار واحد يضبط الخادم وتطبيق الويب معًا.|Eine Auswahl legt Server und Web-App zugleich fest.|Una sola elección configura el servidor y la aplicación web.|یک انتخاب، سرور و برنامه وب را با هم تنظیم می‌کند.|Un seul choix règle à la fois le serveur et l’application web.|एक ही विकल्प सर्वर और वेब ऐप दोनों तय करता है।|Una sola scelta imposta sia il server sia l’app web.|1 つの選択でサーバーと Web アプリの両方が決まります。|Uma única escolha define o servidor e o aplicativo web.|Один выбор задаёт и сервер, и веб-приложение.|เลือกครั้งเดียวกำหนดทั้งเซิร์ฟเวอร์และเว็บแอป|一个选择同时设置服务器和网页应用。',
  'Web app address, if different':
    'عنوان تطبيق الويب، إذا كان مختلفًا|Adresse der Web-App, falls abweichend|Dirección de la aplicación web, si es distinta|نشانی برنامه وب، اگر متفاوت است|Adresse de l’application web, si différente|वेब ऐप का पता, यदि अलग हो|Indirizzo dell’app web, se diverso|Web アプリのアドレス（異なる場合）|Endereço do aplicativo web, se for diferente|Адрес веб-приложения, если отличается|ที่อยู่เว็บแอป หากต่างกัน|网页应用地址（如不同）',
  'Search models':
    'البحث في النماذج|Modelle suchen|Buscar modelos|جستجوی مدل‌ها|Rechercher des modèles|मॉडल खोजें|Cerca modelli|モデルを検索|Pesquisar modelos|Поиск моделей|ค้นหาโมเดล|搜索模型',
  'No matching models':
    'لا توجد نماذج مطابقة|Keine passenden Modelle|No hay modelos coincidentes|مدل منطبقی نیست|Aucun modèle correspondant|कोई मेल खाता मॉडल नहीं|Nessun modello corrispondente|一致するモデルはありません|Nenhum modelo correspondente|Нет подходящих моделей|ไม่พบโมเดลที่ตรงกัน|没有匹配的模型',
};

export const designCardsTranslations = Object.fromEntries(
  locales.map((locale, index) => [
    locale,
    Object.fromEntries(
      Object.entries(rows).map(([message, row]) => [message, row.split('|')[index]]),
    ),
  ]),
);
