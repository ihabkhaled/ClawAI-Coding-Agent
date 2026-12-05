// SSH and contract tools: approval card lines and the setting description.
export const optInWaveTranslations = {
  ar: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'أوامر تُشغَّل في نقاط محددة من التشغيل. تُضبط هنا لا في `.clawai` عن قصد: الخطّاف ينفّذ أمرًا، وقراءته من محتوى مساحة العمل تجعل استنساخ مستودع كافيًا لتنفيذ شيفرة. وحده خطّاف `before-tool` المعلَّم بـ `blocking` يمكنه إيقاف استدعاء؛ وما عداه إرشادي. تُقرأ إعدادات المستخدم الخاصة بك فقط؛ ويتم تجاهل الخطافات في إعدادات المشروع.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'مقدار ما يطلبه ClawAI من موافقة قبل التنفيذ. في وضعي Auto Edit وAutonomous Scoped يمكن لتشغيل الوكيل تطبيق التعديلات على مساحة العمل دون أن يطلب منك مراجعتها أولًا. يمكن لإعداد مساحة العمل أن يجعل ذلك أكثر صرامة فقط. الاختيار من محدد الموافقة يُحفظ على هذا الحاسوب لمساحة العمل ويحل محل إعداد المستخدم.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'يحدد ملف .vscode/settings.json في مساحة العمل وضع موافقة أكثر صرامة (clawAI.permissionMode). أزله من هناك لاستخدام الوضع الذي اخترته.',
    'Read a server over SSH': 'قراءة خادم عبر SSH',
    'Check an API against its contract file': 'فحص واجهة برمجية مقابل ملف العقد',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'السماح للوكيل بفحص واجهة برمجية مقابل ملف OpenAPI أو Postman في مساحة العمل. متوقف افتراضياً. تُرسل طلبات GET وHEAD فقط، وإلى المضيفين في قائمة السماح لـHTTP فقط. تُحتسب إعدادات المستخدم الخاصة بك فقط؛ لا يمكن لمشروع تفعيل ذلك.',
  },
  de: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'Befehle, die an bestimmten Punkten eines Laufs ausgeführt werden. Bewusst hier statt in `.clawai` konfiguriert: Ein Hook führt einen Befehl aus, und würde er aus Arbeitsbereichsinhalten gelesen, genügte das Klonen eines Repositorys, um Code auszuführen. Nur ein als `blocking` markierter `before-tool`-Hook kann einen Aufruf stoppen; alles andere ist beratend. Es werden nur Ihre Benutzereinstellungen gelesen; Hooks in den Einstellungen eines Projekts werden ignoriert.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'Wie viel ClawAI nachfragt, bevor es handelt. In Auto Edit und Autonomous Scoped kann ein Agentenlauf Änderungen am Arbeitsbereich anwenden, ohne Sie vorher um eine Prüfung zu bitten. Eine Arbeitsbereichseinstellung kann dies nur strenger machen. Eine in der Genehmigungsauswahl getroffene Wahl wird für den Arbeitsbereich auf diesem Computer gespeichert und ersetzt Ihre Benutzereinstellung.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'Die Datei .vscode/settings.json dieses Arbeitsbereichs legt einen strengeren Freigabemodus fest (clawAI.permissionMode). Entfernen Sie ihn dort, um den gewählten Modus zu verwenden.',
    'Read a server over SSH': 'Einen Server über SSH lesen',
    'Check an API against its contract file': 'Eine API gegen ihre Vertragsdatei prüfen',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Erlaubt dem Agenten, eine API gegen eine OpenAPI- oder Postman-Datei im Arbeitsbereich zu prüfen. Standardmäßig aus. Es werden nur GET- und HEAD-Anfragen gesendet, nur an Hosts der HTTP-Zulassungsliste. Nur Ihre eigenen Benutzereinstellungen zählen; ein Projekt kann dies nicht einschalten.',
  },
  es: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'Comandos que se ejecutan en ciertos puntos de una ejecución. Se configuran aquí y no en `.clawai` a propósito: un hook ejecuta un comando, y leerlo del contenido del espacio de trabajo haría que clonar un repositorio bastara para ejecutar código. Solo un hook `before-tool` marcado como `blocking` puede detener una llamada; todo lo demás es informativo. Solo se leen tus ajustes de usuario; los hooks en los ajustes de un proyecto se ignoran.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'Cuánto pregunta ClawAI antes de actuar. En Auto Edit y Autonomous Scoped, una ejecución del agente puede aplicar cambios en el espacio de trabajo sin pedirte que los revises antes. Un ajuste del espacio de trabajo solo puede hacerlo más estricto. La elección hecha en el selector de aprobación se guarda en este equipo para el espacio de trabajo y sustituye a tu ajuste de usuario.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'El archivo .vscode/settings.json de este espacio de trabajo fija un modo de aprobación más estricto (clawAI.permissionMode). Quítalo allí para usar el modo que elegiste.',
    'Read a server over SSH': 'Leer un servidor por SSH',
    'Check an API against its contract file': 'Comprobar una API con su archivo de contrato',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Permite al agente comprobar una API con un archivo OpenAPI o Postman del espacio de trabajo. Desactivado por defecto. Solo se envían solicitudes GET y HEAD, y solo a los hosts de la lista permitida de HTTP. Solo cuentan tus ajustes de usuario; un proyecto no puede activarlo.',
  },
  fa: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'فرمان‌هایی که در نقاط مشخصی از یک اجرا اجرا می‌شوند. عمداً اینجا و نه در `.clawai` تنظیم می‌شوند: هوک یک فرمان اجرا می‌کند و خواندن آن از محتوای فضای کاری باعث می‌شود کلون کردن یک مخزن برای اجرای کد کافی باشد. فقط هوک `before-tool` که با `blocking` علامت‌گذاری شده می‌تواند یک فراخوانی را متوقف کند؛ بقیه صرفاً مشورتی هستند. فقط تنظیمات کاربری شما خوانده می‌شود؛ هوک‌های تنظیمات پروژه نادیده گرفته می‌شوند.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'میزان پرسش ClawAI پیش از اقدام. در Auto Edit و Autonomous Scoped، اجرای عامل می‌تواند ویرایش‌های فضای کاری را بدون درخواست بازبینی قبلی شما اعمال کند. تنظیم فضای کاری فقط می‌تواند آن را سخت‌گیرانه‌تر کند. انتخاب انجام‌شده در انتخابگر تأیید برای این فضای کاری روی همین رایانه ذخیره می‌شود و جای تنظیم کاربری شما را می‌گیرد.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'فایل .vscode/settings.json این فضای کاری حالت تأیید سخت‌گیرانه‌تری تعیین کرده است (clawAI.permissionMode). برای استفاده از حالت انتخابی، آن را از آنجا بردارید.',
    'Read a server over SSH': 'خواندن یک سرور از طریق SSH',
    'Check an API against its contract file': 'بررسی یک API با فایل قرارداد آن',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'به عامل اجازه می‌دهد یک API را با فایل OpenAPI یا Postman در فضای کاری بررسی کند. به‌طور پیش‌فرض خاموش است. فقط درخواست‌های GET و HEAD و فقط به میزبان‌های فهرست مجاز HTTP فرستاده می‌شود. فقط تنظیمات کاربری خودتان اثر دارد؛ یک پروژه نمی‌تواند این را روشن کند.',
  },
  fr: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      "Commandes exécutées à certains moments d'une exécution. Configurées ici plutôt que dans `.clawai` à dessein : un hook exécute une commande, et le lire depuis le contenu de l'espace de travail signifierait que cloner un dépôt suffit à exécuter du code. Seul un hook `before-tool` marqué `blocking` peut arrêter un appel ; tout le reste est consultatif. Seuls vos paramètres utilisateur sont lus ; les hooks des paramètres d'un projet sont ignorés.",
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      "Détermine à quel point ClawAI demande avant d'agir. En modes Auto Edit et Autonomous Scoped, une exécution de l'agent peut appliquer des modifications à l'espace de travail sans vous demander de les relire au préalable. Un paramètre d'espace de travail peut seulement rendre cela plus strict. Un choix fait dans le sélecteur d'approbation est enregistré sur cet ordinateur pour l'espace de travail et remplace votre paramètre utilisateur.",
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'Le fichier .vscode/settings.json de cet espace de travail impose un mode d’approbation plus strict (clawAI.permissionMode). Retirez-le pour utiliser le mode choisi.',
    'Read a server over SSH': 'Lire un serveur par SSH',
    'Check an API against its contract file': 'Vérifier une API avec son fichier de contrat',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Permet à l’agent de vérifier une API avec un fichier OpenAPI ou Postman de l’espace de travail. Désactivé par défaut. Seules les requêtes GET et HEAD sont envoyées, uniquement aux hôtes de la liste autorisée HTTP. Seuls vos paramètres utilisateur comptent ; un projet ne peut pas l’activer.',
  },
  hi: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'रन के तय बिंदुओं पर चलाने के लिए कमांड। इन्हें जानबूझकर `.clawai` के बजाय यहाँ कॉन्फ़िगर किया जाता है: हुक एक कमांड चलाता है, और उसे वर्कस्पेस सामग्री से पढ़ने पर रिपॉज़िटरी क्लोन करना ही कोड चलाने के लिए काफ़ी होता। केवल `blocking` चिह्नित `before-tool` हुक किसी कॉल को रोक सकता है; बाकी सब परामर्शात्मक हैं। केवल आपकी उपयोगकर्ता सेटिंग्स पढ़ी जाती हैं; प्रोजेक्ट की सेटिंग्स के हुक अनदेखे किए जाते हैं।',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'कार्रवाई से पहले ClawAI कितना पूछता है। Auto Edit और Autonomous Scoped में एजेंट रन आपसे पहले समीक्षा माँगे बिना वर्कस्पेस में बदलाव लागू कर सकता है। वर्कस्पेस सेटिंग इसे केवल और सख्त कर सकती है। स्वीकृति चयनकर्ता में किया गया चुनाव इस कंप्यूटर पर उस वर्कस्पेस के लिए सहेजा जाता है और आपकी उपयोगकर्ता सेटिंग की जगह लेता है।',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'इस वर्कस्पेस की .vscode/settings.json ने अधिक सख्त स्वीकृति मोड तय किया है (clawAI.permissionMode)। अपना चुना मोड इस्तेमाल करने के लिए उसे वहाँ से हटाएँ।',
    'Read a server over SSH': 'SSH से सर्वर पढ़ें',
    'Check an API against its contract file': 'API को उसकी अनुबंध फ़ाइल से जाँचें',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'एजेंट को वर्कस्पेस की OpenAPI या Postman फ़ाइल से API जाँचने दें। डिफ़ॉल्ट रूप से बंद। केवल GET और HEAD अनुरोध भेजे जाते हैं, और केवल HTTP अनुमति सूची के होस्ट को। केवल आपकी उपयोगकर्ता सेटिंग्स मान्य हैं; कोई प्रोजेक्ट इसे चालू नहीं कर सकता।',
  },
  it: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      "Comandi da eseguire in determinati punti di un'esecuzione. Configurati qui e non in `.clawai` di proposito: un hook esegue un comando, e leggerlo dal contenuto dell'area di lavoro renderebbe sufficiente clonare un repository per eseguire codice. Solo un hook `before-tool` contrassegnato `blocking` può fermare una chiamata; tutto il resto è consultivo. Vengono lette solo le tue impostazioni utente; gli hook nelle impostazioni di un progetto sono ignorati.",
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      "Quanto ClawAI chiede prima di agire. In Auto Edit e Autonomous Scoped, un'esecuzione dell'agente può applicare modifiche all'area di lavoro senza chiederti prima di rivederle. Un'impostazione dell'area di lavoro può solo renderlo più restrittivo. La scelta fatta nel selettore di approvazione viene salvata su questo computer per l'area di lavoro e sostituisce la tua impostazione utente.",
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'Il file .vscode/settings.json di questo spazio di lavoro imposta una modalità di approvazione più restrittiva (clawAI.permissionMode). Rimuovila lì per usare la modalità scelta.',
    'Read a server over SSH': 'Leggere un server tramite SSH',
    'Check an API against its contract file': 'Verificare un’API con il suo file di contratto',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Consente all’agente di verificare un’API con un file OpenAPI o Postman dello spazio di lavoro. Disattivato per impostazione predefinita. Vengono inviate solo richieste GET e HEAD, solo agli host dell’elenco consentito HTTP. Contano solo le tue impostazioni utente; un progetto non può attivarlo.',
  },
  ja: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      '実行中の特定の時点で実行するコマンドです。意図的に `.clawai` ではなくここで設定します。フックはコマンドを実行するため、ワークスペースの内容から読み込むと、リポジトリをクローンするだけでコードが実行されてしまいます。`blocking` を指定した `before-tool` フックだけが呼び出しを停止でき、それ以外は参考扱いです。読み込まれるのはユーザー設定のみで、プロジェクト設定内のフックは無視されます。',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'ClawAI が操作前にどの程度確認するかを指定します。Auto Edit と Autonomous Scoped では、エージェントの実行は事前のレビューを求めずにワークスペースの編集を適用できます。ワークスペース設定はこれを厳しくすることしかできません。承認セレクターでの選択は、このコンピューターにワークスペースごとに保存され、ユーザー設定より優先されます。',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'このワークスペースの .vscode/settings.json に、より厳しい承認モード (clawAI.permissionMode) が設定されています。選んだモードを使うには、そこから削除してください。',
    'Read a server over SSH': 'SSH でサーバーを読み取る',
    'Check an API against its contract file': 'API を契約ファイルと照合する',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'ワークスペース内の OpenAPI または Postman ファイルで API を確認することをエージェントに許可します。既定はオフです。送信されるのは GET と HEAD のみで、HTTP の許可リストにあるホストに限られます。ユーザー自身の設定だけが有効で、プロジェクトからは有効にできません。',
  },
  pt: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'Comandos executados em pontos de uma execução. Configurados aqui, e não em `.clawai`, de propósito: um hook executa um comando, e lê-lo do conteúdo do espaço de trabalho faria com que clonar um repositório bastasse para executar código. Apenas um hook `before-tool` marcado como `blocking` pode interromper uma chamada; todo o resto é consultivo. Apenas as suas configurações de usuário são lidas; hooks nas configurações de um projeto são ignorados.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'Quanto o ClawAI pergunta antes de agir. Em Auto Edit e Autonomous Scoped, uma execução do agente pode aplicar edições no espaço de trabalho sem pedir que você as revise antes. Uma configuração do espaço de trabalho só pode tornar isso mais rígido. A escolha feita no seletor de aprovação é salva neste computador para o espaço de trabalho e substitui a sua configuração de usuário.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'O arquivo .vscode/settings.json deste espaço de trabalho define um modo de aprovação mais rígido (clawAI.permissionMode). Remova-o de lá para usar o modo escolhido.',
    'Read a server over SSH': 'Ler um servidor por SSH',
    'Check an API against its contract file': 'Verificar uma API com o ficheiro de contrato',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Permite ao agente verificar uma API com um ficheiro OpenAPI ou Postman do espaço de trabalho. Desativado por predefinição. Só são enviados pedidos GET e HEAD, e apenas para os anfitriões da lista permitida de HTTP. Só contam as suas definições de utilizador; um projeto não o pode ativar.',
  },
  ru: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'Команды, выполняемые в определённые моменты запуска. Настраиваются здесь, а не в `.clawai`, намеренно: хук выполняет команду, и чтение его из содержимого рабочей области означало бы, что для выполнения кода достаточно клонировать репозиторий. Остановить вызов может только хук `before-tool` с пометкой `blocking`; остальные носят рекомендательный характер. Читаются только ваши пользовательские настройки; хуки в настройках проекта игнорируются.',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'Насколько часто ClawAI спрашивает разрешение перед действием. В режимах Auto Edit и Autonomous Scoped запуск агента может применять правки в рабочей области, не прося вас сначала их проверить. Настройка рабочей области может только ужесточить это. Выбор в переключателе подтверждения сохраняется на этом компьютере для рабочей области и заменяет вашу пользовательскую настройку.',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'Файл .vscode/settings.json этой рабочей области задаёт более строгий режим подтверждения (clawAI.permissionMode). Удалите его там, чтобы использовать выбранный режим.',
    'Read a server over SSH': 'Чтение сервера по SSH',
    'Check an API against its contract file': 'Проверка API по файлу контракта',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'Разрешает агенту проверять API по файлу OpenAPI или Postman из рабочей области. По умолчанию выключено. Отправляются только запросы GET и HEAD и только на узлы из списка разрешённых для HTTP. Учитываются только ваши пользовательские настройки; проект не может это включить.',
  },
  th: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      'คำสั่งที่จะรันตามจุดต่างๆ ของการทำงาน ตั้งใจให้กำหนดที่นี่แทนใน `.clawai`: ฮุกจะรันคำสั่ง และการอ่านจากเนื้อหาของพื้นที่ทำงานจะทำให้เพียงโคลนรีโพซิทอรีก็รันโค้ดได้ เฉพาะฮุก `before-tool` ที่กำหนด `blocking` เท่านั้นที่หยุดการเรียกได้ ที่เหลือเป็นเพียงคำแนะนำ ระบบอ่านเฉพาะการตั้งค่าผู้ใช้ของคุณ ฮุกในการตั้งค่าของโปรเจกต์จะถูกละเว้น',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'กำหนดว่า ClawAI จะถามก่อนดำเนินการมากน้อยเพียงใด ในโหมด Auto Edit และ Autonomous Scoped การรันของเอเจนต์สามารถใช้การแก้ไขกับพื้นที่ทำงานได้โดยไม่ขอให้คุณตรวจสอบก่อน การตั้งค่าของพื้นที่ทำงานทำได้เพียงทำให้เข้มงวดขึ้น ตัวเลือกจากตัวเลือกการอนุมัติจะถูกเก็บไว้ในคอมพิวเตอร์เครื่องนี้สำหรับพื้นที่ทำงานนั้น และใช้แทนการตั้งค่าผู้ใช้ของคุณ',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      'ไฟล์ .vscode/settings.json ของพื้นที่ทำงานนี้กำหนดโหมดอนุมัติที่เข้มงวดกว่า (clawAI.permissionMode) ให้ลบออกจากไฟล์นั้นเพื่อใช้โหมดที่คุณเลือก',
    'Read a server over SSH': 'อ่านเซิร์ฟเวอร์ผ่าน SSH',
    'Check an API against its contract file': 'ตรวจสอบ API กับไฟล์สัญญา',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      'อนุญาตให้เอเจนต์ตรวจสอบ API กับไฟล์ OpenAPI หรือ Postman ในพื้นที่ทำงาน ปิดอยู่โดยค่าเริ่มต้น ส่งเฉพาะคำขอ GET และ HEAD ไปยังโฮสต์ในรายการอนุญาต HTTP เท่านั้น นับเฉพาะการตั้งค่าผู้ใช้ของคุณ โปรเจกต์เปิดเองไม่ได้',
  },
  zh: {
    "Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. Only a `before-tool` hook marked `blocking` can stop a call; everything else is advisory. Only your user settings are read; hooks in a project's settings are ignored.":
      '在运行的特定时间点执行的命令。特意在此处而非 `.clawai` 中配置：钩子会执行命令，如果从工作区内容中读取，那么仅克隆一个仓库就足以执行代码。只有标记为 `blocking` 的 `before-tool` 钩子可以阻止调用；其余仅供参考。仅读取您的用户设置；项目设置中的钩子会被忽略。',
    'How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first. A workspace setting can only make this stricter. A choice made in the Approval selector is stored on this computer for the workspace and replaces your user setting.':
      'ClawAI 在执行操作前询问的程度。在 Auto Edit 和 Autonomous Scoped 模式下，代理运行可以直接应用工作区编辑，而无需先请您审阅。工作区设置只能使其更严格。在审批选择器中所做的选择会针对该工作区保存在此计算机上，并替代您的用户设置。',
    "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.":
      '此工作区的 .vscode/settings.json 设置了更严格的审批模式 (clawAI.permissionMode)。请在该文件中删除它，才能使用您选择的模式。',
    'Read a server over SSH': '通过 SSH 读取服务器',
    'Check an API against its contract file': '按契约文件检查 API',
    'Let the agent check an API against an OpenAPI or Postman file in the workspace. Off by default. Only GET and HEAD requests are sent, only to the hosts in the HTTP allow list. Only your own user settings count; a project cannot turn this on.':
      '允许代理按工作区中的 OpenAPI 或 Postman 文件检查 API。默认关闭。仅发送 GET 和 HEAD 请求，且仅发往 HTTP 允许列表中的主机。只有您自己的用户设置有效；项目无法开启此功能。',
  },
};
