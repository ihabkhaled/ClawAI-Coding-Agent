// What failure reports gained: the new paragraph of the consent screen and the setting's description. Each locale
// lists its sentences in SOURCES order.

const SOURCES = [
  'New in this version: for a failed run, a report also holds the kind of error and the step it happened at, both from a fixed list, and up to 8 function names with line numbers from the ClawAI extension itself.',
  'Send reports about failed runs to ClawAI, after you agree on the consent screen. They hold failure codes, the kind and step of a failure, built-in tool names, function names and line numbers of this extension, versions and counts, never your code, prompts, file names, contents or tokens. Off by default. Nothing is sent while zero data retention is on or VS Code telemetry is off.',
];

function table(values) {
  if (values.length !== SOURCES.length) throw new Error('failure report table length mismatch');
  return Object.fromEntries(SOURCES.map((source, index) => [source, values[index]]));
}

export const diagnosticReportTranslations = {
  ar: table([
    'جديد في هذا الإصدار: عند فشل تشغيل، يتضمن التقرير أيضًا نوع الخطأ والخطوة التي حدث فيها، وكلاهما من قائمة ثابتة، وما يصل إلى 8 أسماء دوال مع أرقام الأسطر من إضافة ClawAI نفسها.',
    'إرسال تقارير عن عمليات التشغيل الفاشلة إلى ClawAI بعد موافقتك في شاشة الموافقة. تتضمن رموز الأعطال، ونوع العطل وخطوته، وأسماء الأدوات المضمنة، وأسماء دوال هذه الإضافة وأرقام أسطرها، والإصدارات والأعداد، ولا تتضمن أبدًا شيفرتك أو مطالباتك أو أسماء ملفاتك أو محتوياتها أو رموز الدخول. متوقف افتراضيًا. لا يُرسل شيء أثناء تفعيل عدم الاحتفاظ بالبيانات أو إيقاف قياس VS Code عن بُعد.',
  ]),
  de: table([
    'Neu in dieser Version: Bei einem fehlgeschlagenen Lauf enthält ein Bericht auch die Art des Fehlers und den Schritt, in dem er auftrat (beides aus einer festen Liste), sowie bis zu 8 Funktionsnamen mit Zeilennummern aus der ClawAI-Erweiterung selbst.',
    'Berichte über fehlgeschlagene Läufe an ClawAI senden, nachdem Sie im Einwilligungsdialog zugestimmt haben. Sie enthalten Fehlercodes, Art und Schritt eines Fehlers, Namen integrierter Tools, Funktionsnamen und Zeilennummern dieser Erweiterung, Versionen und Zähler, niemals Ihren Code, Ihre Prompts, Dateinamen, Inhalte oder Tokens. Standardmäßig aus. Es wird nichts gesendet, solange Zero Data Retention aktiv oder die VS Code-Telemetrie ausgeschaltet ist.',
  ]),
  es: table([
    'Nuevo en esta versión: cuando falla una ejecución, el informe también incluye el tipo de error y el paso en que ocurrió, ambos de una lista fija, y hasta 8 nombres de funciones con números de línea de la propia extensión ClawAI.',
    'Enviar a ClawAI informes sobre ejecuciones fallidas, después de que aceptes en la pantalla de consentimiento. Incluyen códigos de fallo, el tipo y el paso de un fallo, nombres de herramientas integradas, nombres de funciones y números de línea de esta extensión, versiones y recuentos; nunca tu código, tus prompts, nombres de archivos, contenidos ni tokens. Desactivado de forma predeterminada. No se envía nada mientras la retención de datos cero esté activada o la telemetría de VS Code esté desactivada.',
  ]),
  fa: table([
    'تازه در این نسخه: برای اجرای ناموفق، گزارش نوع خطا و مرحله‌ای را که در آن رخ داده (هر دو از فهرستی ثابت) و حداکثر ۸ نام تابع همراه با شماره خط از خود افزونه ClawAI را نیز در بر دارد.',
    'پس از موافقت شما در صفحه رضایت، گزارش اجراهای ناموفق به ClawAI فرستاده می‌شود. این گزارش‌ها کدهای خطا، نوع و مرحله خطا، نام ابزارهای داخلی، نام توابع و شماره خط‌های این افزونه، نسخه‌ها و شمارش‌ها را دارند و هرگز کد، پرامپت، نام فایل‌ها، محتوا یا توکن‌های شما را ندارند. به‌طور پیش‌فرض خاموش است. تا وقتی نگهداری صفر داده روشن یا دورسنجی VS Code خاموش باشد چیزی فرستاده نمی‌شود.',
  ]),
  fr: table([
    "Nouveau dans cette version : en cas d'échec d'une exécution, le rapport contient aussi le type d'erreur et l'étape où elle s'est produite, tous deux issus d'une liste fixe, et jusqu'à 8 noms de fonctions avec numéros de ligne provenant de l'extension ClawAI elle-même.",
    "Envoyer à ClawAI des rapports sur les exécutions échouées, après votre accord sur l'écran de consentement. Ils contiennent des codes d'échec, le type et l'étape d'un échec, les noms des outils intégrés, les noms de fonctions et numéros de ligne de cette extension, des versions et des compteurs, jamais votre code, vos prompts, noms de fichiers, contenus ou jetons. Désactivé par défaut. Rien n'est envoyé tant que la conservation zéro des données est active ou que la télémétrie de VS Code est désactivée.",
  ]),
  hi: table([
    'इस संस्करण में नया: किसी रन के विफल होने पर रिपोर्ट में त्रुटि का प्रकार और वह चरण भी होता है जहाँ वह हुई (दोनों एक तय सूची से), और ClawAI एक्सटेंशन के अपने अधिकतम 8 फ़ंक्शन नाम, लाइन नंबर के साथ।',
    'सहमति स्क्रीन पर आपकी सहमति के बाद विफल रन की रिपोर्ट ClawAI को भेजें। इनमें विफलता कोड, विफलता का प्रकार और चरण, अंतर्निहित टूल के नाम, इस एक्सटेंशन के फ़ंक्शन नाम और लाइन नंबर, संस्करण और गिनतियाँ होती हैं; आपका कोड, प्रॉम्प्ट, फ़ाइल नाम, सामग्री या टोकन कभी नहीं। डिफ़ॉल्ट रूप से बंद। शून्य डेटा प्रतिधारण चालू या VS Code टेलीमेट्री बंद होने पर कुछ नहीं भेजा जाता।',
  ]),
  it: table([
    "Novità di questa versione: quando un'esecuzione fallisce, il rapporto contiene anche il tipo di errore e il passaggio in cui è avvenuto, entrambi da un elenco fisso, e fino a 8 nomi di funzioni con numeri di riga dell'estensione ClawAI stessa.",
    'Invia a ClawAI rapporti sulle esecuzioni fallite, dopo il tuo consenso nella schermata di consenso. Contengono codici di errore, tipo e passaggio di un errore, nomi degli strumenti integrati, nomi di funzioni e numeri di riga di questa estensione, versioni e conteggi, mai il tuo codice, i prompt, i nomi dei file, i contenuti o i token. Disattivato per impostazione predefinita. Non viene inviato nulla mentre la conservazione zero dei dati è attiva o la telemetria di VS Code è disattivata.',
  ]),
  ja: table([
    'このバージョンの新機能: 実行が失敗した場合、レポートにはエラーの種類と発生した段階（どちらも固定の一覧から選ばれます）、および ClawAI 拡張機能自体の関数名と行番号が最大 8 件含まれます。',
    '同意画面で同意した後、失敗した実行のレポートを ClawAI に送信します。含まれるのは失敗コード、失敗の種類と段階、組み込みツール名、この拡張機能の関数名と行番号、バージョン、件数で、コード、プロンプト、ファイル名、内容、トークンは含まれません。既定ではオフです。データ保持ゼロが有効な間、または VS Code のテレメトリがオフの間は何も送信されません。',
  ]),
  pt: table([
    'Novidade nesta versão: quando uma execução falha, o relatório também inclui o tipo de erro e a etapa em que ocorreu, ambos de uma lista fixa, e até 8 nomes de funções com números de linha da própria extensão ClawAI.',
    'Enviar ao ClawAI relatórios sobre execuções com falha, depois que você concordar na tela de consentimento. Eles contêm códigos de falha, o tipo e a etapa de uma falha, nomes de ferramentas integradas, nomes de funções e números de linha desta extensão, versões e contagens, nunca o seu código, prompts, nomes de arquivos, conteúdos ou tokens. Desativado por padrão. Nada é enviado enquanto a retenção zero de dados estiver ativa ou a telemetria do VS Code estiver desativada.',
  ]),
  ru: table([
    'Новое в этой версии: если запуск завершился сбоем, отчёт также содержит тип ошибки и шаг, на котором она произошла (оба из фиксированного списка), и до 8 имён функций с номерами строк самого расширения ClawAI.',
    'Отправлять в ClawAI отчёты о неудачных запусках после вашего согласия на экране согласия. Они содержат коды сбоев, тип и шаг сбоя, названия встроенных инструментов, имена функций и номера строк этого расширения, версии и счётчики, но никогда ваш код, запросы, имена файлов, их содержимое или токены. По умолчанию выключено. Ничего не отправляется, пока включено нулевое хранение данных или выключена телеметрия VS Code.',
  ]),
  th: table([
    'ใหม่ในเวอร์ชันนี้: เมื่อการรันล้มเหลว รายงานจะมีประเภทของข้อผิดพลาดและขั้นตอนที่เกิดขึ้นด้วย (ทั้งสองมาจากรายการที่กำหนดไว้) และชื่อฟังก์ชันพร้อมหมายเลขบรรทัดของส่วนขยาย ClawAI เองไม่เกิน 8 รายการ',
    'ส่งรายงานการรันที่ล้มเหลวไปยัง ClawAI หลังจากคุณยินยอมในหน้าจอขอความยินยอม รายงานมีรหัสความล้มเหลว ประเภทและขั้นตอนของความล้มเหลว ชื่อเครื่องมือในตัว ชื่อฟังก์ชันและหมายเลขบรรทัดของส่วนขยายนี้ เวอร์ชันและจำนวน โดยไม่มีโค้ด พรอมต์ ชื่อไฟล์ เนื้อหา หรือโทเค็นของคุณ ปิดไว้เป็นค่าเริ่มต้น จะไม่ส่งสิ่งใดขณะเปิดการไม่เก็บรักษาข้อมูลหรือปิดเทเลเมทรีของ VS Code',
  ]),
  zh: table([
    '此版本新增：运行失败时，报告还包含错误类型和发生错误的步骤（两者均取自固定列表），以及最多 8 个来自 ClawAI 扩展自身的函数名和行号。',
    '在你于同意界面表示同意后，向 ClawAI 发送失败运行的报告。报告包含失败代码、失败的类型和步骤、内置工具名称、本扩展的函数名和行号、版本和计数，绝不包含你的代码、提示词、文件名、内容或令牌。默认关闭。启用零数据保留或关闭 VS Code 遥测时不发送任何内容。',
  ]),
};
