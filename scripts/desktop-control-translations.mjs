// The three desktop control settings. Each locale lists its sentences in SOURCES order.

const SOURCES = [
  'Let the agent operate an app inside a separate container with its own virtual screen, never your own desktop. Every action asks you first. It works only with a desktop image and when your ClawAI server and organization allow it.',
  'The container image desktop control runs. Leave it empty to use the image this version pins. When there is none, desktop control stays off.',
  'Let desktop control use terminal windows inside its container. Every action still asks you first.',
];

function table(values) {
  if (values.length !== SOURCES.length) throw new Error('desktop control table length mismatch');
  return Object.fromEntries(SOURCES.map((source, index) => [source, values[index]]));
}

export const desktopControlTranslations = {
  ar: table([
    'اسمح للوكيل بتشغيل تطبيق داخل حاوية منفصلة لها شاشة افتراضية خاصة بها، وليس سطح مكتبك أبدًا. كل إجراء يطلب موافقتك أولًا. لا يعمل إلا مع وجود صورة لسطح المكتب وعندما يسمح به خادم ClawAI ومؤسستك.',
    'صورة الحاوية التي يشغّلها التحكم في سطح المكتب. اتركها فارغة لاستخدام الصورة المثبّتة في هذا الإصدار. عند عدم وجود صورة يبقى التحكم في سطح المكتب متوقفًا.',
    'اسمح للتحكم في سطح المكتب باستخدام نوافذ الطرفية داخل حاويته. يظل كل إجراء يطلب موافقتك أولًا.',
  ]),
  de: table([
    'Erlaubt dem Agenten, eine App in einem getrennten Container mit eigenem virtuellem Bildschirm zu bedienen, nie Ihren eigenen Desktop. Jede Aktion fragt zuerst. Funktioniert nur mit einem Desktop-Image und wenn Ihr ClawAI-Server und Ihre Organisation es erlauben.',
    'Das Container-Image, das die Desktopsteuerung ausführt. Leer lassen, um das in dieser Version festgelegte Image zu verwenden. Gibt es keines, bleibt die Desktopsteuerung aus.',
    'Erlaubt der Desktopsteuerung, Terminalfenster in ihrem Container zu verwenden. Jede Aktion fragt weiterhin zuerst.',
  ]),
  es: table([
    'Permite que el agente maneje una aplicación dentro de un contenedor aparte con su propia pantalla virtual, nunca tu escritorio. Cada acción te pregunta primero. Solo funciona con una imagen de escritorio y cuando tu servidor de ClawAI y tu organización lo permiten.',
    'La imagen de contenedor que ejecuta el control de escritorio. Déjala vacía para usar la imagen fijada por esta versión. Si no hay ninguna, el control de escritorio permanece desactivado.',
    'Permite que el control de escritorio use ventanas de terminal dentro de su contenedor. Cada acción te sigue preguntando primero.',
  ]),
  fa: table([
    'به عامل اجازه می‌دهد برنامه‌ای را درون کانتینری جدا با صفحه‌نمایش مجازی خودش کنترل کند، هرگز دسکتاپ خود شما. هر اقدام ابتدا از شما می‌پرسد. فقط با داشتن تصویر دسکتاپ و وقتی سرور ClawAI و سازمان شما اجازه دهند کار می‌کند.',
    'تصویر کانتینری که کنترل دسکتاپ اجرا می‌کند. برای استفاده از تصویر تعیین‌شده در این نسخه خالی بگذارید. اگر تصویری نباشد، کنترل دسکتاپ خاموش می‌ماند.',
    'به کنترل دسکتاپ اجازه می‌دهد از پنجره‌های پایانه درون کانتینر خود استفاده کند. هر اقدام همچنان ابتدا از شما می‌پرسد.',
  ]),
  fr: table([
    "Autorise l'agent à piloter une application dans un conteneur séparé doté de son propre écran virtuel, jamais votre bureau. Chaque action vous demande d'abord. Fonctionne uniquement avec une image de bureau et si votre serveur ClawAI et votre organisation l'autorisent.",
    "L'image de conteneur exécutée par le contrôle du bureau. Laissez vide pour utiliser l'image épinglée par cette version. S'il n'y en a pas, le contrôle du bureau reste désactivé.",
    "Autorise le contrôle du bureau à utiliser des fenêtres de terminal dans son conteneur. Chaque action vous demande toujours d'abord.",
  ]),
  hi: table([
    'एजेंट को अपनी अलग वर्चुअल स्क्रीन वाले अलग कंटेनर के अंदर किसी ऐप को चलाने दें, आपके अपने डेस्कटॉप को कभी नहीं। हर क्रिया पहले आपसे पूछती है। यह केवल डेस्कटॉप इमेज होने पर और आपके ClawAI सर्वर व संगठन की अनुमति होने पर काम करता है।',
    'वह कंटेनर इमेज जिसे डेस्कटॉप कंट्रोल चलाता है। इस संस्करण में तय इमेज के लिए खाली छोड़ें। कोई इमेज न होने पर डेस्कटॉप कंट्रोल बंद रहता है।',
    'डेस्कटॉप कंट्रोल को अपने कंटेनर के अंदर टर्मिनल विंडो उपयोग करने दें। हर क्रिया तब भी पहले आपसे पूछती है।',
  ]),
  it: table([
    "Consente all'agente di usare un'app in un contenitore separato con un proprio schermo virtuale, mai il tuo desktop. Ogni azione chiede prima conferma. Funziona solo con un'immagine desktop e se il tuo server ClawAI e la tua organizzazione lo consentono.",
    "L'immagine del contenitore eseguita dal controllo del desktop. Lascia vuoto per usare l'immagine fissata da questa versione. Se non ce n'è una, il controllo del desktop resta disattivato.",
    'Consente al controllo del desktop di usare finestre di terminale nel suo contenitore. Ogni azione chiede comunque prima conferma.',
  ]),
  ja: table([
    'エージェントが、専用の仮想画面を持つ別のコンテナー内のアプリを操作できるようにします。あなた自身のデスクトップは操作しません。すべての操作は事前に確認します。デスクトップ用イメージがあり、ClawAI サーバーと組織が許可している場合にのみ動作します。',
    'デスクトップ操作が実行するコンテナーイメージです。空欄の場合、このバージョンで固定されたイメージを使います。イメージがない場合、デスクトップ操作はオフのままです。',
    'デスクトップ操作がコンテナー内のターミナルウィンドウを使えるようにします。すべての操作は引き続き事前に確認します。',
  ]),
  pt: table([
    'Permite que o agente opere um aplicativo em um contêiner separado com sua própria tela virtual, nunca a sua área de trabalho. Cada ação pergunta a você antes. Funciona apenas com uma imagem de área de trabalho e quando o seu servidor ClawAI e a sua organização permitem.',
    'A imagem de contêiner que o controle da área de trabalho executa. Deixe vazio para usar a imagem fixada por esta versão. Sem imagem, o controle da área de trabalho fica desligado.',
    'Permite que o controle da área de trabalho use janelas de terminal dentro do contêiner. Cada ação ainda pergunta a você antes.',
  ]),
  ru: table([
    'Разрешает агенту управлять приложением внутри отдельного контейнера с собственным виртуальным экраном, но никогда не вашим рабочим столом. Перед каждым действием запрашивается подтверждение. Работает только при наличии образа рабочего стола и если это разрешают ваш сервер ClawAI и организация.',
    'Образ контейнера, который запускает управление рабочим столом. Оставьте пустым, чтобы использовать образ, закреплённый в этой версии. Если образа нет, управление рабочим столом остаётся выключенным.',
    'Разрешает управлению рабочим столом использовать окна терминала внутри своего контейнера. Перед каждым действием по-прежнему запрашивается подтверждение.',
  ]),
  th: table([
    'อนุญาตให้เอเจนต์ควบคุมแอปภายในคอนเทนเนอร์แยกที่มีหน้าจอเสมือนของตัวเอง ไม่ใช่เดสก์ท็อปของคุณ ทุกการกระทำจะถามคุณก่อน ใช้งานได้เมื่อมีอิมเมจเดสก์ท็อป และเซิร์ฟเวอร์ ClawAI กับองค์กรของคุณอนุญาตเท่านั้น',
    'อิมเมจคอนเทนเนอร์ที่การควบคุมเดสก์ท็อปใช้ เว้นว่างไว้เพื่อใช้อิมเมจที่เวอร์ชันนี้กำหนด หากไม่มีอิมเมจ การควบคุมเดสก์ท็อปจะปิดอยู่',
    'อนุญาตให้การควบคุมเดสก์ท็อปใช้หน้าต่างเทอร์มินัลภายในคอนเทนเนอร์ของมัน ทุกการกระทำยังคงถามคุณก่อน',
  ]),
  zh: table([
    '允许代理操作独立容器（带有自己的虚拟屏幕）中的应用，绝不操作你自己的桌面。每个操作都会先询问你。仅当有桌面镜像且你的 ClawAI 服务器和组织允许时才可用。',
    '桌面控制运行的容器镜像。留空则使用此版本固定的镜像。没有镜像时，桌面控制保持关闭。',
    '允许桌面控制使用其容器内的终端窗口。每个操作仍会先询问你。',
  ]),
};
