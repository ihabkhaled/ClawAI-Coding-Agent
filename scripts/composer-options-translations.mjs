// The notice while Bypass waits for the organization policy, and what Output folders means.
const keys = [
  "Bypass permissions is waiting for your organization's policy to load. ClawAI asks before each action until it does.",
  'Folders outside your project that you let the agent create or change files in. You approve each write.',
];

export const composerOptionsTranslations = Object.fromEntries(
  Object.entries({
    ar: [
      'تجاوز الأذونات ينتظر تحميل سياسة مؤسستك. يطلب ClawAI الموافقة قبل كل إجراء إلى أن تُحمَّل.',
      'مجلدات خارج مشروعك تسمح للوكيل بإنشاء ملفات فيها أو تعديلها. توافق على كل عملية كتابة.',
    ],
    de: [
      '„Berechtigungen umgehen“ wartet, bis die Richtlinie Ihrer Organisation geladen ist. Bis dahin fragt ClawAI vor jeder Aktion.',
      'Ordner außerhalb Ihres Projekts, in denen der Agent Dateien erstellen oder ändern darf. Sie genehmigen jeden Schreibvorgang.',
    ],
    es: [
      'Omitir permisos espera a que se cargue la política de su organización. Hasta entonces, ClawAI pregunta antes de cada acción.',
      'Carpetas fuera de su proyecto en las que permite que el agente cree o cambie archivos. Usted aprueba cada escritura.',
    ],
    fa: [
      '«دور زدن مجوزها» منتظر بارگیری سیاست سازمان شماست. تا آن زمان ClawAI پیش از هر کار اجازه می‌گیرد.',
      'پوشه‌هایی بیرون از پروژه که اجازه می‌دهید عامل در آن‌ها فایل بسازد یا تغییر دهد. هر نوشتن را شما تأیید می‌کنید.',
    ],
    fr: [
      'Le mode « Ignorer les autorisations » attend le chargement de la stratégie de votre organisation. D’ici là, ClawAI demande avant chaque action.',
      'Dossiers hors de votre projet dans lesquels vous laissez l’agent créer ou modifier des fichiers. Vous approuvez chaque écriture.',
    ],
    hi: [
      'अनुमतियाँ बायपास करें आपके संगठन की नीति लोड होने की प्रतीक्षा में है। तब तक ClawAI हर कार्रवाई से पहले पूछेगा।',
      'आपके प्रोजेक्ट के बाहर के फ़ोल्डर जिनमें आप एजेंट को फ़ाइलें बनाने या बदलने देते हैं। हर लेखन को आप स्वीकृत करते हैं।',
    ],
    it: [
      'Ignora autorizzazioni attende il caricamento del criterio della tua organizzazione. Fino ad allora ClawAI chiede prima di ogni azione.',
      'Cartelle fuori dal progetto in cui consenti all’agente di creare o modificare file. Approvi ogni scrittura.',
    ],
    ja: [
      '「権限のバイパス」は組織のポリシーの読み込みを待っています。読み込まれるまで、ClawAI は操作のたびに確認します。',
      'エージェントにファイルの作成や変更を許可する、プロジェクト外のフォルダーです。書き込みは毎回あなたが承認します。',
    ],
    pt: [
      'Ignorar permissões aguarda o carregamento da política da sua organização. Até lá, o ClawAI pergunta antes de cada ação.',
      'Pastas fora do seu projeto em que você permite que o agente crie ou altere arquivos. Você aprova cada gravação.',
    ],
    ru: [
      'Обход разрешений ждёт загрузки политики вашей организации. До этого ClawAI спрашивает перед каждым действием.',
      'Папки вне проекта, в которых вы разрешаете агенту создавать и изменять файлы. Каждую запись вы подтверждаете.',
    ],
    th: [
      'โหมดข้ามการขออนุญาตกำลังรอโหลดนโยบายขององค์กรคุณ ระหว่างนี้ ClawAI จะถามก่อนทุกการกระทำ',
      'โฟลเดอร์นอกโปรเจกต์ที่คุณอนุญาตให้เอเจนต์สร้างหรือแก้ไขไฟล์ คุณอนุมัติการเขียนทุกครั้ง',
    ],
    zh: [
      '“绕过权限”正在等待加载您组织的策略。加载之前，ClawAI 会在每个操作前询问。',
      '项目之外、您允许代理创建或修改文件的文件夹。每次写入都由您批准。',
    ],
  }).map(([locale, values]) => [
    locale,
    Object.fromEntries(keys.map((key, index) => [key, values[index]])),
  ]),
);
