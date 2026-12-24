// The 2026-12-24 batch: limits, database connections, parallel chats, the sandbox default and the MCP approval card.
export const agentFleetTranslations = {
  ar: {
    'Add database connection': 'إضافة اتصال بقاعدة بيانات',
    'Remove database connection': 'إزالة اتصال قاعدة بيانات',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'سلسلة الاتصال الخاصة بـ {0}. تُحفظ في التخزين السري للمحرر ولا تُعرض للنموذج أبدًا. تبقى الكتابة في بيئة الإنتاج معطّلة.',
    'Connection to remove': 'الاتصال المراد إزالته',
    'Database connection removed: {0}': 'تمت إزالة اتصال قاعدة البيانات: {0}',
    'Database connection saved: {0}': 'تم حفظ اتصال قاعدة البيانات: {0}',
    'Database engine': 'محرك قاعدة البيانات',
    Development: 'التطوير',
    'Enter a name of up to 200 characters.': 'أدخل اسمًا لا يتجاوز 200 حرف.',
    'Enter the connection first.': 'أدخل الاتصال أولًا.',
    'Enter the path of an existing database file.': 'أدخل مسار ملف قاعدة بيانات موجود.',
    'Environment (production writes stay switched off)':
      'البيئة (تبقى الكتابة في بيئة الإنتاج معطّلة)',
    'Name of this connection': 'اسم هذا الاتصال',
    'No database connections are saved.': 'لا توجد اتصالات قواعد بيانات محفوظة.',
    'Path of the {0} database file. The file is opened read-only.':
      'مسار ملف قاعدة بيانات {0}. يُفتح الملف للقراءة فقط.',
    Production: 'الإنتاج',
    'Run a statement on a database with no read-only mode':
      'تنفيذ عبارة على قاعدة بيانات بلا وضع قراءة فقط',
    Staging: 'الإعداد المرحلي',
    'The connection must start with one of: {0}': 'يجب أن يبدأ الاتصال بأحد: {0}',
    'The database connection was not saved.': 'لم يتم حفظ اتصال قاعدة البيانات.',
    'This database has no read-only mode, so every statement is asked.':
      'لا يوجد وضع قراءة فقط في قاعدة البيانات هذه، لذا تُطلب الموافقة على كل عبارة.',
    'This is not a valid connection.': 'هذا الاتصال غير صالح.',
    'Trust this workspace before adding a database connection.':
      'امنح هذه المساحة الثقة قبل إضافة اتصال بقاعدة بيانات.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'المدة بالثواني التي قد يستغرقها بحث واحد أو سرد للملفات قبل أن يرد بما وجده.',
    'How many files one search may open.': 'عدد الملفات التي يمكن لبحث واحد فتحها.',
    'How much text one search may read in total, in megabytes.':
      'إجمالي النص الذي يمكن لبحث واحد قراءته، بالميغابايت.',
    'How many matching lines a search returns.': 'عدد الأسطر المطابقة التي يعيدها البحث.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'تتخطى عمليات البحث الملفات الأكبر من هذا العدد من الكيلوبايت.',
    'The biggest file the read tool opens, in megabytes.':
      'أكبر ملف تفتحه أداة القراءة، بالميغابايت.',
    'How many entries a folder listing returns.': 'عدد العناصر التي يعيدها سرد المجلد.',
    'How many paths a file-name pattern returns.': 'عدد المسارات التي يعيدها نمط أسماء الملفات.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'المدة بالثواني التي يعمل بها الأمر عندما لا يحدد النموذج وقتًا. لا تتجاوز الحد الأقصى لوقت الأمر.',
    'The longest time, in seconds, any command may be given.':
      'أطول مدة بالثواني يمكن منحها لأي أمر.',
    'How many characters of command output are returned to the model.':
      'عدد أحرف ناتج الأمر التي تُعاد إلى النموذج.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'عدد المحادثات التي يمكن أن تعمل في وقت واحد داخل نافذة واحدة (من 1 إلى 8). الرسالتان في المحادثة نفسها تنتظر إحداهما الأخرى دائمًا. ويظل حد الخادم نفسه ساريًا. خفض هذه القيمة لا يوقف أي محادثة قيد التشغيل.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'بيئة معزولة لأوامر الصدفة التي ينفذها الوكيل. auto (الافتراضي): أقوى بيئة متوفرة على هذا الحاسوب (bubblewrap على Linux وsandbox-exec على macOS، وإلا docker عند تحديد صورة). إذا لم تتوفر أي بيئة، كما في Windows، تعمل الأوامر بصلاحياتك أنت وتذكر كل نتيجة ذلك. off: حدود فقط، ولا يختاره إلا أنت. الآلية المحددة بالاسم مطلوبة: تُرفض الأوامر إذا لم تكن متاحة. يستطيع الأمر المعزول تغيير الملفات داخل مساحة العمل (بما فيها .git و.vscode) والمجلد المؤقت فقط، ولا شبكة له ما لم تسمح بها. لا يستطيع قراءة بيانات الدخول المحفوظة في المجلدات المعروفة، لكنه يقرأ الملفات الأخرى التي تقرؤها أنت. مع Docker تتم مشاركة مساحة العمل فقط. لا تُعتمد إلا إعداداتك الخاصة.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'فشل أمر لأن البيئة المعزولة تُبقي الشبكة مغلقة. لم يُنفَّذ شيء خارج البيئة المعزولة. هل تسمح بالوصول إلى الشبكة للأوامر المعزولة؟ بدون قائمة مواقع تكون الشبكة مفتوحة بالكامل؛ يمكنك تقييدها في {0}.',
    'Allow network': 'السماح بالشبكة',
    'Keep it off': 'إبقاؤها مغلقة',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'فشل أمر لأن البيئة المعزولة تسمح للأوامر بتغيير الملفات في مشروعك والمجلدات المؤقتة فقط. لم يُنفَّذ شيء خارج البيئة المعزولة. يمكنك إيقاف البيئة المعزولة من الإعداد {0}.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'تعذّر تشغيل البيئة المعزولة للأوامر على هذا الحاسوب، فلذلك فشل أمر. لم يُنفَّذ شيء خارج البيئة المعزولة. يمكنك إيقاف البيئة المعزولة من الإعداد {0}.',
    'Turn the sandbox off': 'إيقاف البيئة المعزولة',
    'Keep it on': 'إبقاؤها مفعّلة',
    'What this will do': 'ما الذي سيفعله هذا',
    'MCP server: {0}': 'خادم MCP: {0}',
    'MCP tool: {0}': 'أداة MCP: {0}',
    'Targets named in the arguments: {0}': 'الأهداف المذكورة في الوسائط: {0}',
    'List the configured MCP servers': 'عرض خوادم MCP المُعدّة',
    'Start MCP server {0} and list its tools': 'تشغيل خادم MCP {0} وعرض أدواته',
    'Call MCP tool {0} on server {1}': 'استدعاء أداة MCP {0} على الخادم {1}',
  },
  de: {
    'Add database connection': 'Datenbankverbindung hinzufügen',
    'Remove database connection': 'Datenbankverbindung entfernen',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'Verbindungszeichenfolge für {0}. Sie wird im geheimen Speicher des Editors abgelegt und nie dem Modell gezeigt. Schreibzugriffe auf Produktion bleiben ausgeschaltet.',
    'Connection to remove': 'Zu entfernende Verbindung',
    'Database connection removed: {0}': 'Datenbankverbindung entfernt: {0}',
    'Database connection saved: {0}': 'Datenbankverbindung gespeichert: {0}',
    'Database engine': 'Datenbank-Engine',
    Development: 'Entwicklung',
    'Enter a name of up to 200 characters.': 'Geben Sie einen Namen mit höchstens 200 Zeichen ein.',
    'Enter the connection first.': 'Geben Sie zuerst die Verbindung ein.',
    'Enter the path of an existing database file.':
      'Geben Sie den Pfad einer vorhandenen Datenbankdatei ein.',
    'Environment (production writes stay switched off)':
      'Umgebung (Schreibzugriffe auf Produktion bleiben ausgeschaltet)',
    'Name of this connection': 'Name dieser Verbindung',
    'No database connections are saved.': 'Es sind keine Datenbankverbindungen gespeichert.',
    'Path of the {0} database file. The file is opened read-only.':
      'Pfad der {0}-Datenbankdatei. Die Datei wird schreibgeschützt geöffnet.',
    Production: 'Produktion',
    'Run a statement on a database with no read-only mode':
      'Eine Anweisung auf einer Datenbank ohne Nur-Lese-Modus ausführen',
    Staging: 'Staging',
    'The connection must start with one of: {0}':
      'Die Verbindung muss mit einem der folgenden Präfixe beginnen: {0}',
    'The database connection was not saved.': 'Die Datenbankverbindung wurde nicht gespeichert.',
    'This database has no read-only mode, so every statement is asked.':
      'Diese Datenbank hat keinen Nur-Lese-Modus, daher wird bei jeder Anweisung nachgefragt.',
    'This is not a valid connection.': 'Dies ist keine gültige Verbindung.',
    'Trust this workspace before adding a database connection.':
      'Vertrauen Sie diesem Arbeitsbereich, bevor Sie eine Datenbankverbindung hinzufügen.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'Wie lange eine Suche oder Dateiauflistung höchstens dauern darf (in Sekunden), bevor sie mit dem bisher Gefundenen antwortet.',
    'How many files one search may open.': 'Wie viele Dateien eine Suche höchstens öffnen darf.',
    'How much text one search may read in total, in megabytes.':
      'Wie viel Text eine Suche insgesamt lesen darf (in Megabyte).',
    'How many matching lines a search returns.': 'Wie viele Trefferzeilen eine Suche zurückgibt.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'Dateien, die größer als so viele Kilobyte sind, überspringt die Suche.',
    'The biggest file the read tool opens, in megabytes.':
      'Die größte Datei, die das Lesewerkzeug öffnet (in Megabyte).',
    'How many entries a folder listing returns.':
      'Wie viele Einträge eine Ordnerauflistung zurückgibt.',
    'How many paths a file-name pattern returns.':
      'Wie viele Pfade ein Dateinamenmuster zurückgibt.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'Wie lange ein Befehl läuft (in Sekunden), wenn das Modell keine Zeit angibt. Nie mehr als die maximale Befehlszeit.',
    'The longest time, in seconds, any command may be given.':
      'Die längste Zeit (in Sekunden), die ein Befehl bekommen darf.',
    'How many characters of command output are returned to the model.':
      'Wie viele Zeichen der Befehlsausgabe an das Modell zurückgehen.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Wie viele Unterhaltungen in einem Fenster gleichzeitig laufen dürfen (1 bis 8). Zwei Eingaben in derselben Unterhaltung warten immer aufeinander. Das Limit des Servers gilt weiterhin. Ein niedrigerer Wert beendet keine laufende Unterhaltung.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'Sandbox für Shell-Befehle des Agenten. auto (Standard): die stärkste, die dieser Computer hat (bubblewrap unter Linux, sandbox-exec unter macOS, sonst docker, wenn ein Image gesetzt ist). Gibt es keine, etwa unter Windows, laufen Befehle mit Ihren eigenen Rechten, und jedes Ergebnis sagt das. off: nur begrenzt; nur Sie selbst können es wählen. Ein benannter Mechanismus ist Pflicht: Ist er nicht verfügbar, werden Befehle abgelehnt. Ein Befehl in der Sandbox darf Dateien nur im Arbeitsbereich (einschließlich .git und .vscode) und in temp ändern und hat kein Netzwerk, solange Sie es nicht erlauben. Gespeicherte Anmeldungen in bekannten Ordnern kann er nicht lesen, andere Dateien, die Sie lesen können, aber schon. Mit Docker wird nur der Arbeitsbereich geteilt. Nur Ihre eigenen Einstellungen zählen.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'Ein Befehl ist fehlgeschlagen, weil die Sandbox das Netzwerk abschaltet. Außerhalb der Sandbox wurde nichts ausgeführt. Netzwerkzugriff für Befehle in der Sandbox erlauben? Ohne Seitenliste ist es vollständig offen; beschränken Sie es in {0}.',
    'Allow network': 'Netzwerk erlauben',
    'Keep it off': 'Aus lassen',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Ein Befehl ist fehlgeschlagen, weil die Sandbox Dateiänderungen nur in Ihrem Projekt und in temporären Ordnern erlaubt. Außerhalb der Sandbox wurde nichts ausgeführt. Sie können die Sandbox in der Einstellung {0} ausschalten.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Die Befehls-Sandbox konnte auf diesem Computer nicht starten, daher ist ein Befehl fehlgeschlagen. Außerhalb der Sandbox wurde nichts ausgeführt. Sie können die Sandbox in der Einstellung {0} ausschalten.',
    'Turn the sandbox off': 'Sandbox ausschalten',
    'Keep it on': 'Eingeschaltet lassen',
    'What this will do': 'Was das bewirkt',
    'MCP server: {0}': 'MCP-Server: {0}',
    'MCP tool: {0}': 'MCP-Werkzeug: {0}',
    'Targets named in the arguments: {0}': 'In den Argumenten genannte Ziele: {0}',
    'List the configured MCP servers': 'Die eingerichteten MCP-Server auflisten',
    'Start MCP server {0} and list its tools':
      'MCP-Server {0} starten und seine Werkzeuge auflisten',
    'Call MCP tool {0} on server {1}': 'MCP-Werkzeug {0} auf Server {1} aufrufen',
  },
  es: {
    'Add database connection': 'Añadir conexión de base de datos',
    'Remove database connection': 'Quitar conexión de base de datos',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'Cadena de conexión para {0}. Se guarda en el almacén secreto del editor y nunca se muestra al modelo. Las escrituras en producción siguen desactivadas.',
    'Connection to remove': 'Conexión que se quitará',
    'Database connection removed: {0}': 'Conexión de base de datos eliminada: {0}',
    'Database connection saved: {0}': 'Conexión de base de datos guardada: {0}',
    'Database engine': 'Motor de base de datos',
    Development: 'Desarrollo',
    'Enter a name of up to 200 characters.': 'Escribe un nombre de hasta 200 caracteres.',
    'Enter the connection first.': 'Escribe primero la conexión.',
    'Enter the path of an existing database file.':
      'Escribe la ruta de un archivo de base de datos existente.',
    'Environment (production writes stay switched off)':
      'Entorno (las escrituras en producción siguen desactivadas)',
    'Name of this connection': 'Nombre de esta conexión',
    'No database connections are saved.': 'No hay conexiones de base de datos guardadas.',
    'Path of the {0} database file. The file is opened read-only.':
      'Ruta del archivo de base de datos {0}. El archivo se abre en solo lectura.',
    Production: 'Producción',
    'Run a statement on a database with no read-only mode':
      'Ejecutar una instrucción en una base de datos sin modo de solo lectura',
    Staging: 'Preproducción',
    'The connection must start with one of: {0}': 'La conexión debe empezar por uno de estos: {0}',
    'The database connection was not saved.': 'No se guardó la conexión de base de datos.',
    'This database has no read-only mode, so every statement is asked.':
      'Esta base de datos no tiene modo de solo lectura, así que se pregunta por cada instrucción.',
    'This is not a valid connection.': 'La conexión no es válida.',
    'Trust this workspace before adding a database connection.':
      'Confía en esta carpeta de trabajo antes de añadir una conexión de base de datos.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'Cuántos segundos puede tardar una búsqueda o un listado de archivos antes de responder con lo que tiene.',
    'How many files one search may open.': 'Cuántos archivos puede abrir una búsqueda.',
    'How much text one search may read in total, in megabytes.':
      'Cuánto texto puede leer una búsqueda en total, en megabytes.',
    'How many matching lines a search returns.':
      'Cuántas líneas coincidentes devuelve una búsqueda.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'Una búsqueda omite los archivos de más kilobytes que este valor.',
    'The biggest file the read tool opens, in megabytes.':
      'El archivo más grande que abre la herramienta de lectura, en megabytes.',
    'How many entries a folder listing returns.':
      'Cuántas entradas devuelve el listado de una carpeta.',
    'How many paths a file-name pattern returns.':
      'Cuántas rutas devuelve un patrón de nombres de archivo.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'Cuántos segundos se ejecuta un comando cuando el modelo no indica tiempo. Nunca supera el tiempo máximo de comando.',
    'The longest time, in seconds, any command may be given.':
      'El tiempo máximo, en segundos, que se puede dar a cualquier comando.',
    'How many characters of command output are returned to the model.':
      'Cuántos caracteres de la salida de un comando se devuelven al modelo.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Cuántas conversaciones pueden ejecutarse a la vez en una ventana (de 1 a 8). Dos mensajes de la misma conversación siempre esperan uno al otro. El límite del servidor sigue vigente. Reducir este valor nunca detiene una conversación en curso.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'Sandbox para los comandos de shell del agente. auto (predeterminado): la más fuerte que tenga este equipo (bubblewrap en Linux, sandbox-exec en macOS, si no docker cuando hay una imagen). Si no hay ninguna, como en Windows, los comandos se ejecutan con tus propios permisos y cada resultado lo indica. off: solo con límites; solo tú puedes elegirlo. Un mecanismo con nombre es obligatorio: si no está disponible, los comandos se rechazan. Un comando en la sandbox solo puede cambiar archivos en el espacio de trabajo (incluidos .git y .vscode) y en temp, y no tiene red salvo que la permitas. No puede leer inicios de sesión guardados en carpetas conocidas, pero sí otros archivos que tú puedes leer. Con Docker solo se comparte el espacio de trabajo. Solo cuentan tus propios ajustes.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'Un comando falló porque la sandbox mantiene la red apagada. No se ejecutó nada fuera de la sandbox. ¿Permitir el acceso a la red a los comandos de la sandbox? Sin lista de sitios queda totalmente abierta; límitala en {0}.',
    'Allow network': 'Permitir red',
    'Keep it off': 'Mantener apagada',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Un comando falló porque la sandbox solo permite cambiar archivos en tu proyecto y en carpetas temporales. No se ejecutó nada fuera de la sandbox. Puedes desactivar la sandbox en el ajuste {0}.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'La sandbox de comandos no pudo iniciarse en este equipo, así que un comando falló. No se ejecutó nada fuera de la sandbox. Puedes desactivar la sandbox en el ajuste {0}.',
    'Turn the sandbox off': 'Desactivar la sandbox',
    'Keep it on': 'Mantener activada',
    'What this will do': 'Qué hará esto',
    'MCP server: {0}': 'Servidor MCP: {0}',
    'MCP tool: {0}': 'Herramienta MCP: {0}',
    'Targets named in the arguments: {0}': 'Destinos nombrados en los argumentos: {0}',
    'List the configured MCP servers': 'Mostrar los servidores MCP configurados',
    'Start MCP server {0} and list its tools':
      'Iniciar el servidor MCP {0} y mostrar sus herramientas',
    'Call MCP tool {0} on server {1}': 'Llamar a la herramienta MCP {0} en el servidor {1}',
  },
  fa: {
    'Add database connection': 'افزودن اتصال پایگاه داده',
    'Remove database connection': 'حذف اتصال پایگاه داده',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'رشته اتصال برای {0}. در ذخیره‌ساز محرمانه ویرایشگر نگه‌داری می‌شود و هرگز به مدل نشان داده نمی‌شود. نوشتن در محیط تولید خاموش می‌ماند.',
    'Connection to remove': 'اتصالی که حذف می‌شود',
    'Database connection removed: {0}': 'اتصال پایگاه داده حذف شد: {0}',
    'Database connection saved: {0}': 'اتصال پایگاه داده ذخیره شد: {0}',
    'Database engine': 'موتور پایگاه داده',
    Development: 'توسعه',
    'Enter a name of up to 200 characters.': 'نامی حداکثر ۲۰۰ نویسه وارد کنید.',
    'Enter the connection first.': 'ابتدا اتصال را وارد کنید.',
    'Enter the path of an existing database file.': 'مسیر یک فایل پایگاه داده موجود را وارد کنید.',
    'Environment (production writes stay switched off)': 'محیط (نوشتن در محیط تولید خاموش می‌ماند)',
    'Name of this connection': 'نام این اتصال',
    'No database connections are saved.': 'هیچ اتصال پایگاه داده‌ای ذخیره نشده است.',
    'Path of the {0} database file. The file is opened read-only.':
      'مسیر فایل پایگاه داده {0}. فایل فقط‌خواندنی باز می‌شود.',
    Production: 'تولید',
    'Run a statement on a database with no read-only mode':
      'اجرای یک دستور روی پایگاه داده‌ای بدون حالت فقط‌خواندنی',
    Staging: 'مرحله‌بندی',
    'The connection must start with one of: {0}': 'اتصال باید با یکی از این‌ها شروع شود: {0}',
    'The database connection was not saved.': 'اتصال پایگاه داده ذخیره نشد.',
    'This database has no read-only mode, so every statement is asked.':
      'این پایگاه داده حالت فقط‌خواندنی ندارد، پس برای هر دستور تأیید پرسیده می‌شود.',
    'This is not a valid connection.': 'این اتصال معتبر نیست.',
    'Trust this workspace before adding a database connection.':
      'پیش از افزودن اتصال پایگاه داده، به این فضای کار اعتماد کنید.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'حداکثر زمان یک جستجو یا فهرست‌کردن فایل‌ها به ثانیه، پیش از آنکه با آنچه یافته پاسخ دهد.',
    'How many files one search may open.': 'حداکثر تعداد فایل‌هایی که یک جستجو می‌تواند باز کند.',
    'How much text one search may read in total, in megabytes.':
      'مجموع متنی که یک جستجو می‌تواند بخواند، به مگابایت.',
    'How many matching lines a search returns.': 'تعداد خطوط منطبقی که یک جستجو برمی‌گرداند.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'فایل‌های بزرگ‌تر از این تعداد کیلوبایت در جستجو نادیده گرفته می‌شوند.',
    'The biggest file the read tool opens, in megabytes.':
      'بزرگ‌ترین فایلی که ابزار خواندن باز می‌کند، به مگابایت.',
    'How many entries a folder listing returns.': 'تعداد مواردی که فهرست یک پوشه برمی‌گرداند.',
    'How many paths a file-name pattern returns.':
      'تعداد مسیرهایی که یک الگوی نام فایل برمی‌گرداند.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'مدت اجرای یک فرمان به ثانیه وقتی مدل زمانی نمی‌دهد. هرگز از حداکثر زمان فرمان بیشتر نمی‌شود.',
    'The longest time, in seconds, any command may be given.':
      'بیشترین زمانی که به ثانیه می‌توان به هر فرمان داد.',
    'How many characters of command output are returned to the model.':
      'تعداد نویسه‌های خروجی فرمان که به مدل برگردانده می‌شود.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'تعداد گفتگوهایی که می‌توانند هم‌زمان در یک پنجره اجرا شوند (۱ تا ۸). دو پیام در یک گفتگو همیشه منتظر یکدیگر می‌مانند. محدودیت خود سرور همچنان اعمال می‌شود. کم کردن این مقدار هیچ گفتگوی در حال اجرا را متوقف نمی‌کند.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'جعبه شنی برای دستورهای شل عامل. auto (پیش‌فرض): قوی‌ترین گزینهٔ موجود در این رایانه (bubblewrap در Linux، sandbox-exec در macOS، وگرنه docker در صورت تعیین تصویر). اگر هیچ‌کدام نباشد، مثل Windows، دستورها با دسترسی خود شما اجرا می‌شوند و هر نتیجه این را اعلام می‌کند. off: فقط محدودیت‌های پایه؛ فقط خودتان می‌توانید آن را انتخاب کنید. سازوکار نام‌برده الزامی است: اگر در دسترس نباشد دستورها رد می‌شوند. دستور داخل جعبه شنی فقط در فضای کار (شامل .git و .vscode) و پوشهٔ موقت می‌تواند فایل تغییر دهد و بدون اجازهٔ شما شبکه ندارد. ورودهای ذخیره‌شده در پوشه‌های شناخته‌شده را نمی‌خواند، ولی فایل‌های دیگری را که شما می‌خوانید می‌تواند بخواند. با Docker فقط فضای کار به اشتراک گذاشته می‌شود. فقط تنظیمات خود شما معتبر است.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'یک دستور شکست خورد چون جعبه شنی شبکه را خاموش نگه می‌دارد. چیزی بیرون از جعبه شنی اجرا نشد. دسترسی شبکه برای دستورهای داخل جعبه شنی مجاز شود؟ بدون فهرست سایت‌ها کاملاً باز است؛ آن را در {0} محدود کنید.',
    'Allow network': 'اجازهٔ شبکه',
    'Keep it off': 'خاموش بماند',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'یک دستور شکست خورد چون جعبه شنی فقط اجازهٔ تغییر فایل در پروژهٔ شما و پوشه‌های موقت را می‌دهد. چیزی بیرون از جعبه شنی اجرا نشد. می‌توانید جعبه شنی را در تنظیم {0} خاموش کنید.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'جعبه شنی دستورها در این رایانه شروع نشد و به همین دلیل یک دستور شکست خورد. چیزی بیرون از جعبه شنی اجرا نشد. می‌توانید جعبه شنی را در تنظیم {0} خاموش کنید.',
    'Turn the sandbox off': 'خاموش کردن جعبه شنی',
    'Keep it on': 'روشن بماند',
    'What this will do': 'این کار چه می‌کند',
    'MCP server: {0}': 'سرور MCP: {0}',
    'MCP tool: {0}': 'ابزار MCP: {0}',
    'Targets named in the arguments: {0}': 'هدف‌های نام‌برده در آرگومان‌ها: {0}',
    'List the configured MCP servers': 'فهرست کردن سرورهای MCP پیکربندی‌شده',
    'Start MCP server {0} and list its tools': 'راه‌اندازی سرور MCP {0} و فهرست کردن ابزارهای آن',
    'Call MCP tool {0} on server {1}': 'فراخوانی ابزار MCP {0} روی سرور {1}',
  },
  fr: {
    'Add database connection': 'Ajouter une connexion de base de données',
    'Remove database connection': 'Supprimer la connexion de base de données',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      "Chaîne de connexion pour {0}. Elle est conservée dans le stockage secret de l'éditeur et n'est jamais montrée au modèle. Les écritures en production restent désactivées.",
    'Connection to remove': 'Connexion à supprimer',
    'Database connection removed: {0}': 'Connexion de base de données supprimée : {0}',
    'Database connection saved: {0}': 'Connexion de base de données enregistrée : {0}',
    'Database engine': 'Moteur de base de données',
    Development: 'Développement',
    'Enter a name of up to 200 characters.': 'Saisissez un nom de 200 caractères au plus.',
    'Enter the connection first.': "Saisissez d'abord la connexion.",
    'Enter the path of an existing database file.':
      "Saisissez le chemin d'un fichier de base de données existant.",
    'Environment (production writes stay switched off)':
      'Environnement (les écritures en production restent désactivées)',
    'Name of this connection': 'Nom de cette connexion',
    'No database connections are saved.': "Aucune connexion de base de données n'est enregistrée.",
    'Path of the {0} database file. The file is opened read-only.':
      'Chemin du fichier de base de données {0}. Le fichier est ouvert en lecture seule.',
    Production: 'Production',
    'Run a statement on a database with no read-only mode':
      'Exécuter une instruction sur une base de données sans mode lecture seule',
    Staging: 'Préproduction',
    'The connection must start with one of: {0}':
      "La connexion doit commencer par l'un de ces préfixes : {0}",
    'The database connection was not saved.':
      "La connexion de base de données n'a pas été enregistrée.",
    'This database has no read-only mode, so every statement is asked.':
      "Cette base de données n'a pas de mode lecture seule : chaque instruction est donc soumise à validation.",
    'This is not a valid connection.': "Cette connexion n'est pas valide.",
    'Trust this workspace before adding a database connection.':
      "Faites confiance à cet espace de travail avant d'ajouter une connexion de base de données.",
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      "Durée maximale en secondes d'une recherche ou d'un listage de fichiers avant de répondre avec ce qui a été trouvé.",
    'How many files one search may open.':
      "Nombre maximal de fichiers qu'une recherche peut ouvrir.",
    'How much text one search may read in total, in megabytes.':
      "Quantité totale de texte qu'une recherche peut lire, en mégaoctets.",
    'How many matching lines a search returns.':
      'Nombre de lignes correspondantes renvoyées par une recherche.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'Les fichiers de plus de ce nombre de kilooctets sont ignorés par une recherche.',
    'The biggest file the read tool opens, in megabytes.':
      "Le plus gros fichier que l'outil de lecture ouvre, en mégaoctets.",
    'How many entries a folder listing returns.':
      "Nombre d'entrées renvoyées par le listage d'un dossier.",
    'How many paths a file-name pattern returns.':
      'Nombre de chemins renvoyés par un motif de nom de fichier.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      "Durée d'exécution d'une commande en secondes quand le modèle n'en donne pas. Jamais au-delà du temps maximal de commande.",
    'The longest time, in seconds, any command may be given.':
      'Le temps maximal, en secondes, accordé à une commande.',
    'How many characters of command output are returned to the model.':
      "Nombre de caractères de la sortie d'une commande renvoyés au modèle.",
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Nombre de conversations pouvant s’exécuter en même temps dans une fenêtre (de 1 à 8). Deux messages de la même conversation s’attendent toujours. La limite du serveur s’applique toujours. Réduire cette valeur n’arrête jamais une conversation en cours.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      "Bac à sable pour les commandes shell de l'agent. auto (par défaut) : le plus solide dont dispose cet ordinateur (bubblewrap sous Linux, sandbox-exec sous macOS, sinon docker si une image est définie). Si aucun n'existe, comme sous Windows, les commandes s'exécutent avec vos propres droits et chaque résultat le dit. off : limites seulement ; vous seul pouvez le choisir. Un mécanisme nommé est obligatoire : s'il est indisponible, les commandes sont refusées. Une commande confinée ne peut modifier des fichiers que dans l'espace de travail (y compris .git et .vscode) et dans temp, et n'a pas de réseau sauf si vous l'autorisez. Elle ne peut pas lire les identifiants enregistrés dans les dossiers connus, mais elle lit les autres fichiers que vous pouvez lire. Avec Docker, seul l'espace de travail est partagé. Seuls vos propres paramètres comptent.",
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      "Une commande a échoué car le bac à sable coupe le réseau. Rien n'a été exécuté hors du bac à sable. Autoriser l'accès réseau pour les commandes confinées ? Sans liste de sites, il est entièrement ouvert ; limitez-le dans {0}.",
    'Allow network': 'Autoriser le réseau',
    'Keep it off': 'La laisser coupée',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      "Une commande a échoué car le bac à sable ne permet de modifier des fichiers que dans votre projet et les dossiers temporaires. Rien n'a été exécuté hors du bac à sable. Vous pouvez désactiver le bac à sable dans le paramètre {0}.",
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      "Le bac à sable des commandes n'a pas pu démarrer sur cet ordinateur, donc une commande a échoué. Rien n'a été exécuté hors du bac à sable. Vous pouvez désactiver le bac à sable dans le paramètre {0}.",
    'Turn the sandbox off': 'Désactiver le bac à sable',
    'Keep it on': 'La laisser activée',
    'What this will do': 'Ce que cela va faire',
    'MCP server: {0}': 'Serveur MCP : {0}',
    'MCP tool: {0}': 'Outil MCP : {0}',
    'Targets named in the arguments: {0}': 'Cibles nommées dans les arguments : {0}',
    'List the configured MCP servers': 'Lister les serveurs MCP configurés',
    'Start MCP server {0} and list its tools': 'Démarrer le serveur MCP {0} et lister ses outils',
    'Call MCP tool {0} on server {1}': 'Appeler l’outil MCP {0} sur le serveur {1}',
  },
  hi: {
    'Add database connection': 'डेटाबेस कनेक्शन जोड़ें',
    'Remove database connection': 'डेटाबेस कनेक्शन हटाएँ',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      '{0} के लिए कनेक्शन स्ट्रिंग। इसे एडिटर के गुप्त संग्रह में रखा जाता है और मॉडल को कभी नहीं दिखाया जाता। प्रोडक्शन में लिखना बंद रहता है।',
    'Connection to remove': 'हटाने के लिए कनेक्शन',
    'Database connection removed: {0}': 'डेटाबेस कनेक्शन हटाया गया: {0}',
    'Database connection saved: {0}': 'डेटाबेस कनेक्शन सहेजा गया: {0}',
    'Database engine': 'डेटाबेस इंजन',
    Development: 'डेवलपमेंट',
    'Enter a name of up to 200 characters.': '200 अक्षरों तक का नाम दर्ज करें।',
    'Enter the connection first.': 'पहले कनेक्शन दर्ज करें।',
    'Enter the path of an existing database file.': 'किसी मौजूदा डेटाबेस फ़ाइल का पथ दर्ज करें।',
    'Environment (production writes stay switched off)': 'परिवेश (प्रोडक्शन में लिखना बंद रहता है)',
    'Name of this connection': 'इस कनेक्शन का नाम',
    'No database connections are saved.': 'कोई डेटाबेस कनेक्शन सहेजा नहीं गया है।',
    'Path of the {0} database file. The file is opened read-only.':
      '{0} डेटाबेस फ़ाइल का पथ। फ़ाइल केवल-पढ़ने के लिए खोली जाती है।',
    Production: 'प्रोडक्शन',
    'Run a statement on a database with no read-only mode':
      'बिना केवल-पढ़ने वाले मोड के डेटाबेस पर कथन चलाएँ',
    Staging: 'स्टेजिंग',
    'The connection must start with one of: {0}': 'कनेक्शन इनमें से किसी से शुरू होना चाहिए: {0}',
    'The database connection was not saved.': 'डेटाबेस कनेक्शन सहेजा नहीं गया।',
    'This database has no read-only mode, so every statement is asked.':
      'इस डेटाबेस में केवल-पढ़ने वाला मोड नहीं है, इसलिए हर कथन के लिए पूछा जाता है।',
    'This is not a valid connection.': 'यह कनेक्शन मान्य नहीं है।',
    'Trust this workspace before adding a database connection.':
      'डेटाबेस कनेक्शन जोड़ने से पहले इस कार्यक्षेत्र पर भरोसा करें।',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'एक खोज या फ़ाइल सूची कितने सेकंड चल सकती है, उसके बाद वह जो मिला है उसी के साथ जवाब देती है।',
    'How many files one search may open.': 'एक खोज कितनी फ़ाइलें खोल सकती है।',
    'How much text one search may read in total, in megabytes.':
      'एक खोज कुल कितना टेक्स्ट पढ़ सकती है, मेगाबाइट में।',
    'How many matching lines a search returns.': 'एक खोज कितनी मिलती-जुलती पंक्तियाँ लौटाती है।',
    'Files bigger than this many kilobytes are skipped by a search.':
      'इतने किलोबाइट से बड़ी फ़ाइलें खोज में छोड़ दी जाती हैं।',
    'The biggest file the read tool opens, in megabytes.':
      'पढ़ने का टूल जो सबसे बड़ी फ़ाइल खोलता है, मेगाबाइट में।',
    'How many entries a folder listing returns.': 'एक फ़ोल्डर सूची कितनी प्रविष्टियाँ लौटाती है।',
    'How many paths a file-name pattern returns.': 'फ़ाइल-नाम पैटर्न कितने पथ लौटाता है।',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'जब मॉडल समय न दे तो कमांड कितने सेकंड चलती है। यह कमांड के अधिकतम समय से अधिक नहीं होता।',
    'The longest time, in seconds, any command may be given.':
      'किसी भी कमांड को सेकंड में दिया जा सकने वाला सबसे लंबा समय।',
    'How many characters of command output are returned to the model.':
      'कमांड आउटपुट के कितने अक्षर मॉडल को लौटाए जाते हैं।',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'एक विंडो में एक साथ कितनी बातचीत चल सकती हैं (1 से 8)। एक ही बातचीत के दो प्रॉम्प्ट हमेशा एक-दूसरे का इंतज़ार करते हैं। सर्वर की अपनी सीमा अब भी लागू रहती है। इसे घटाने से चल रही कोई बातचीत नहीं रुकती।',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'एजेंट के शेल कमांड के लिए सैंडबॉक्स। auto (डिफ़ॉल्ट): इस कंप्यूटर पर उपलब्ध सबसे मज़बूत (Linux पर bubblewrap, macOS पर sandbox-exec, नहीं तो इमेज सेट होने पर docker)। कुछ भी उपलब्ध न हो, जैसे Windows पर, तो कमांड आपकी अपनी अनुमतियों से चलते हैं और हर नतीजा यह बताता है। off: केवल सीमाएँ; इसे सिर्फ़ आप चुन सकते हैं। नाम से चुना गया तरीका अनिवार्य है: उपलब्ध न होने पर कमांड अस्वीकार हो जाते हैं। सैंडबॉक्स वाला कमांड फ़ाइलें केवल वर्कस्पेस (.git और .vscode सहित) और temp में बदल सकता है, और आपकी अनुमति के बिना उसके पास नेटवर्क नहीं होता। वह जाने-पहचाने फ़ोल्डरों में सहेजे लॉगिन नहीं पढ़ सकता, पर आपकी पढ़ी जा सकने वाली अन्य फ़ाइलें पढ़ सकता है। Docker के साथ केवल वर्कस्पेस साझा होता है। केवल आपकी अपनी सेटिंग्स मानी जाती हैं।',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'एक कमांड विफल हुआ क्योंकि सैंडबॉक्स नेटवर्क बंद रखता है। सैंडबॉक्स के बाहर कुछ नहीं चलाया गया। क्या सैंडबॉक्स वाले कमांड को नेटवर्क की अनुमति दें? साइट सूची के बिना यह पूरी तरह खुला रहता है; इसे {0} में सीमित करें।',
    'Allow network': 'नेटवर्क की अनुमति दें',
    'Keep it off': 'बंद रखें',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'एक कमांड विफल हुआ क्योंकि सैंडबॉक्स कमांड को केवल आपके प्रोजेक्ट और अस्थायी फ़ोल्डरों में फ़ाइलें बदलने देता है। सैंडबॉक्स के बाहर कुछ नहीं चलाया गया। आप सेटिंग {0} में सैंडबॉक्स बंद कर सकते हैं।',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'इस कंप्यूटर पर कमांड सैंडबॉक्स शुरू नहीं हो सका, इसलिए एक कमांड विफल हुआ। सैंडबॉक्स के बाहर कुछ नहीं चलाया गया। आप सेटिंग {0} में सैंडबॉक्स बंद कर सकते हैं।',
    'Turn the sandbox off': 'सैंडबॉक्स बंद करें',
    'Keep it on': 'चालू रखें',
    'What this will do': 'यह क्या करेगा',
    'MCP server: {0}': 'MCP सर्वर: {0}',
    'MCP tool: {0}': 'MCP टूल: {0}',
    'Targets named in the arguments: {0}': 'तर्कों में बताए गए लक्ष्य: {0}',
    'List the configured MCP servers': 'कॉन्फ़िगर किए गए MCP सर्वर दिखाएँ',
    'Start MCP server {0} and list its tools': 'MCP सर्वर {0} शुरू करें और उसके टूल दिखाएँ',
    'Call MCP tool {0} on server {1}': 'सर्वर {1} पर MCP टूल {0} चलाएँ',
  },
  it: {
    'Add database connection': 'Aggiungi connessione al database',
    'Remove database connection': 'Rimuovi connessione al database',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      "Stringa di connessione per {0}. Viene conservata nell'archivio segreto dell'editor e non viene mai mostrata al modello. Le scritture in produzione restano disattivate.",
    'Connection to remove': 'Connessione da rimuovere',
    'Database connection removed: {0}': 'Connessione al database rimossa: {0}',
    'Database connection saved: {0}': 'Connessione al database salvata: {0}',
    'Database engine': 'Motore del database',
    Development: 'Sviluppo',
    'Enter a name of up to 200 characters.': 'Inserisci un nome di al massimo 200 caratteri.',
    'Enter the connection first.': 'Inserisci prima la connessione.',
    'Enter the path of an existing database file.':
      'Inserisci il percorso di un file di database esistente.',
    'Environment (production writes stay switched off)':
      'Ambiente (le scritture in produzione restano disattivate)',
    'Name of this connection': 'Nome di questa connessione',
    'No database connections are saved.': 'Nessuna connessione al database salvata.',
    'Path of the {0} database file. The file is opened read-only.':
      'Percorso del file di database {0}. Il file viene aperto in sola lettura.',
    Production: 'Produzione',
    'Run a statement on a database with no read-only mode':
      "Esegui un'istruzione su un database senza modalità di sola lettura",
    Staging: 'Staging',
    'The connection must start with one of: {0}':
      'La connessione deve iniziare con uno di questi prefissi: {0}',
    'The database connection was not saved.': 'La connessione al database non è stata salvata.',
    'This database has no read-only mode, so every statement is asked.':
      'Questo database non ha una modalità di sola lettura, quindi viene chiesta conferma per ogni istruzione.',
    'This is not a valid connection.': 'Questa connessione non è valida.',
    'Trust this workspace before adding a database connection.':
      'Considera attendibile questa area di lavoro prima di aggiungere una connessione al database.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'Per quanti secondi può durare una ricerca o un elenco di file prima di rispondere con quanto trovato.',
    'How many files one search may open.': 'Quanti file può aprire una ricerca.',
    'How much text one search may read in total, in megabytes.':
      'Quanto testo può leggere in totale una ricerca, in megabyte.',
    'How many matching lines a search returns.':
      'Quante righe corrispondenti restituisce una ricerca.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'I file più grandi di questi kilobyte vengono saltati da una ricerca.',
    'The biggest file the read tool opens, in megabytes.':
      'Il file più grande che lo strumento di lettura apre, in megabyte.',
    'How many entries a folder listing returns.':
      "Quante voci restituisce l'elenco di una cartella.",
    'How many paths a file-name pattern returns.':
      'Quanti percorsi restituisce un pattern di nomi di file.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'Per quanti secondi gira un comando quando il modello non indica un tempo. Mai oltre il tempo massimo dei comandi.',
    'The longest time, in seconds, any command may be given.':
      'Il tempo massimo, in secondi, concesso a un comando.',
    'How many characters of command output are returned to the model.':
      "Quanti caratteri dell'output di un comando vengono restituiti al modello.",
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Quante conversazioni possono essere eseguite contemporaneamente in una finestra (da 1 a 8). Due messaggi della stessa conversazione si aspettano sempre a vicenda. Il limite del server continua a valere. Ridurre questo valore non interrompe mai una conversazione in corso.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      "Sandbox per i comandi shell dell'agente. auto (predefinito): la più forte che questo computer ha (bubblewrap su Linux, sandbox-exec su macOS, altrimenti docker se è impostata un'immagine). Se non ce n'è nessuna, come su Windows, i comandi vengono eseguiti con i tuoi permessi e ogni risultato lo dice. off: solo limiti; solo tu puoi sceglierlo. Un meccanismo indicato per nome è obbligatorio: se non è disponibile i comandi vengono rifiutati. Un comando nella sandbox può modificare file solo nell'area di lavoro (inclusi .git e .vscode) e in temp, e non ha rete se non la consenti. Non può leggere gli accessi salvati nelle cartelle note, ma legge gli altri file che puoi leggere. Con Docker è condivisa solo l'area di lavoro. Contano solo le tue impostazioni.",
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      "Un comando è fallito perché la sandbox tiene spenta la rete. Nulla è stato eseguito fuori dalla sandbox. Consentire l'accesso alla rete ai comandi nella sandbox? Senza elenco di siti è completamente aperta; limitala in {0}.",
    'Allow network': 'Consenti rete',
    'Keep it off': 'Lascia spenta',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      "Un comando è fallito perché la sandbox consente di modificare file solo nel tuo progetto e nelle cartelle temporanee. Nulla è stato eseguito fuori dalla sandbox. Puoi disattivare la sandbox nell'impostazione {0}.",
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      "La sandbox dei comandi non si è avviata su questo computer, quindi un comando è fallito. Nulla è stato eseguito fuori dalla sandbox. Puoi disattivare la sandbox nell'impostazione {0}.",
    'Turn the sandbox off': 'Disattiva la sandbox',
    'Keep it on': 'Lascia attiva',
    'What this will do': 'Che cosa farà',
    'MCP server: {0}': 'Server MCP: {0}',
    'MCP tool: {0}': 'Strumento MCP: {0}',
    'Targets named in the arguments: {0}': 'Destinazioni indicate negli argomenti: {0}',
    'List the configured MCP servers': 'Elencare i server MCP configurati',
    'Start MCP server {0} and list its tools':
      'Avviare il server MCP {0} ed elencarne gli strumenti',
    'Call MCP tool {0} on server {1}': 'Chiamare lo strumento MCP {0} sul server {1}',
  },
  ja: {
    'Add database connection': 'データベース接続を追加',
    'Remove database connection': 'データベース接続を削除',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      '{0} の接続文字列です。エディターのシークレットストレージに保存され、モデルには表示されません。本番への書き込みはオフのままです。',
    'Connection to remove': '削除する接続',
    'Database connection removed: {0}': 'データベース接続を削除しました: {0}',
    'Database connection saved: {0}': 'データベース接続を保存しました: {0}',
    'Database engine': 'データベースエンジン',
    Development: '開発',
    'Enter a name of up to 200 characters.': '200 文字以内の名前を入力してください。',
    'Enter the connection first.': '先に接続を入力してください。',
    'Enter the path of an existing database file.':
      '既存のデータベースファイルのパスを入力してください。',
    'Environment (production writes stay switched off)': '環境 (本番への書き込みはオフのままです)',
    'Name of this connection': 'この接続の名前',
    'No database connections are saved.': '保存されたデータベース接続はありません。',
    'Path of the {0} database file. The file is opened read-only.':
      '{0} データベースファイルのパスです。ファイルは読み取り専用で開かれます。',
    Production: '本番',
    'Run a statement on a database with no read-only mode':
      '読み取り専用モードのないデータベースでステートメントを実行',
    Staging: 'ステージング',
    'The connection must start with one of: {0}': '接続は次のいずれかで始まる必要があります: {0}',
    'The database connection was not saved.': 'データベース接続は保存されませんでした。',
    'This database has no read-only mode, so every statement is asked.':
      'このデータベースには読み取り専用モードがないため、すべてのステートメントで確認します。',
    'This is not a valid connection.': 'この接続は有効ではありません。',
    'Trust this workspace before adding a database connection.':
      'データベース接続を追加する前に、このワークスペースを信頼してください。',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      '1回の検索またはファイル一覧に使える最大秒数。超えると、それまでに見つけた結果で応答します。',
    'How many files one search may open.': '1回の検索で開けるファイルの最大数。',
    'How much text one search may read in total, in megabytes.':
      '1回の検索で読み取れるテキストの合計量（メガバイト）。',
    'How many matching lines a search returns.': '検索が返す一致行の最大数。',
    'Files bigger than this many kilobytes are skipped by a search.':
      'このキロバイト数を超えるファイルは検索の対象から除外されます。',
    'The biggest file the read tool opens, in megabytes.':
      '読み取りツールが開ける最大のファイルサイズ（メガバイト）。',
    'How many entries a folder listing returns.': 'フォルダー一覧が返す項目の最大数。',
    'How many paths a file-name pattern returns.': 'ファイル名パターンが返すパスの最大数。',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'モデルが時間を指定しないときにコマンドが実行される秒数。コマンドの最大時間を超えることはありません。',
    'The longest time, in seconds, any command may be given.':
      'コマンドに与えられる最長時間（秒）。',
    'How many characters of command output are returned to the model.':
      'コマンド出力のうちモデルに返す文字数。',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      '1 つのウィンドウで同時に実行できる会話の数 (1 から 8)。同じ会話内の 2 つのプロンプトは常に順番に実行されます。サーバー側の上限も引き続き適用されます。この値を下げても、実行中の会話は停止しません。',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'エージェントのシェルコマンド用サンドボックス。auto(既定):このコンピューターで使える最も強力なもの(Linux は bubblewrap、macOS は sandbox-exec、なければイメージ設定時に docker)。Windows のように何も使えない場合、コマンドはあなた自身の権限で実行され、各結果にもその旨が表示されます。off:制限のみ。選べるのはあなただけです。名前で指定した方式は必須で、使えない場合コマンドは拒否されます。サンドボックス内のコマンドが変更できるのはワークスペース(.git と .vscode を含む)と temp 内のファイルだけで、許可しない限りネットワークは使えません。既知のフォルダーに保存されたログイン情報は読めませんが、あなたが読める他のファイルは読めます。Docker ではワークスペースだけが共有されます。あなた自身の設定のみが有効です。',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'サンドボックスがネットワークを遮断しているため、コマンドが失敗しました。サンドボックスの外では何も実行されていません。サンドボックス内のコマンドにネットワークアクセスを許可しますか?サイト一覧がない場合は完全に開放されます。{0} で制限できます。',
    'Allow network': 'ネットワークを許可',
    'Keep it off': 'オフのままにする',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'サンドボックスではプロジェクトと一時フォルダー内のファイルしか変更できないため、コマンドが失敗しました。サンドボックスの外では何も実行されていません。サンドボックスは設定 {0} でオフにできます。',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'このコンピューターではコマンドのサンドボックスを起動できず、コマンドが失敗しました。サンドボックスの外では何も実行されていません。サンドボックスは設定 {0} でオフにできます。',
    'Turn the sandbox off': 'サンドボックスをオフにする',
    'Keep it on': 'オンのままにする',
    'What this will do': 'この操作の内容',
    'MCP server: {0}': 'MCP サーバー: {0}',
    'MCP tool: {0}': 'MCP ツール: {0}',
    'Targets named in the arguments: {0}': '引数で指定された対象: {0}',
    'List the configured MCP servers': '設定済みの MCP サーバーを一覧表示する',
    'Start MCP server {0} and list its tools': 'MCP サーバー {0} を起動してツールを一覧表示する',
    'Call MCP tool {0} on server {1}': 'サーバー {1} の MCP ツール {0} を呼び出す',
  },
  pt: {
    'Add database connection': 'Adicionar conexão de banco de dados',
    'Remove database connection': 'Remover conexão de banco de dados',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'Cadeia de conexão para {0}. Ela fica no armazenamento secreto do editor e nunca é mostrada ao modelo. As gravações em produção continuam desativadas.',
    'Connection to remove': 'Conexão a remover',
    'Database connection removed: {0}': 'Conexão de banco de dados removida: {0}',
    'Database connection saved: {0}': 'Conexão de banco de dados salva: {0}',
    'Database engine': 'Mecanismo de banco de dados',
    Development: 'Desenvolvimento',
    'Enter a name of up to 200 characters.': 'Digite um nome de até 200 caracteres.',
    'Enter the connection first.': 'Digite primeiro a conexão.',
    'Enter the path of an existing database file.':
      'Digite o caminho de um arquivo de banco de dados existente.',
    'Environment (production writes stay switched off)':
      'Ambiente (as gravações em produção continuam desativadas)',
    'Name of this connection': 'Nome desta conexão',
    'No database connections are saved.': 'Não há conexões de banco de dados salvas.',
    'Path of the {0} database file. The file is opened read-only.':
      'Caminho do arquivo de banco de dados {0}. O arquivo é aberto somente para leitura.',
    Production: 'Produção',
    'Run a statement on a database with no read-only mode':
      'Executar uma instrução em um banco de dados sem modo somente leitura',
    Staging: 'Homologação',
    'The connection must start with one of: {0}': 'A conexão deve começar com um destes: {0}',
    'The database connection was not saved.': 'A conexão de banco de dados não foi salva.',
    'This database has no read-only mode, so every statement is asked.':
      'Este banco de dados não tem modo somente leitura, então cada instrução é confirmada com você.',
    'This is not a valid connection.': 'Esta conexão não é válida.',
    'Trust this workspace before adding a database connection.':
      'Confie nesta área de trabalho antes de adicionar uma conexão de banco de dados.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'Quantos segundos uma busca ou listagem de arquivos pode levar antes de responder com o que encontrou.',
    'How many files one search may open.': 'Quantos arquivos uma busca pode abrir.',
    'How much text one search may read in total, in megabytes.':
      'Quanto texto uma busca pode ler no total, em megabytes.',
    'How many matching lines a search returns.':
      'Quantas linhas correspondentes uma busca retorna.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'Arquivos maiores que este número de kilobytes são ignorados pela busca.',
    'The biggest file the read tool opens, in megabytes.':
      'O maior arquivo que a ferramenta de leitura abre, em megabytes.',
    'How many entries a folder listing returns.':
      'Quantas entradas a listagem de uma pasta retorna.',
    'How many paths a file-name pattern returns.':
      'Quantos caminhos um padrão de nome de arquivo retorna.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'Quantos segundos um comando roda quando o modelo não informa tempo. Nunca passa do tempo máximo de comando.',
    'The longest time, in seconds, any command may be given.':
      'O maior tempo, em segundos, que qualquer comando pode receber.',
    'How many characters of command output are returned to the model.':
      'Quantos caracteres da saída de um comando são devolvidos ao modelo.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Quantas conversas podem ser executadas ao mesmo tempo em uma janela (de 1 a 8). Duas mensagens da mesma conversa sempre esperam uma pela outra. O limite do servidor continua valendo. Diminuir este valor nunca interrompe uma conversa em andamento.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'Sandbox para os comandos de shell do agente. auto (padrão): a mais forte que este computador tem (bubblewrap no Linux, sandbox-exec no macOS, senão docker quando há uma imagem). Se não houver nenhuma, como no Windows, os comandos rodam com as suas próprias permissões e cada resultado informa isso. off: apenas limites; só você pode escolhê-lo. Um mecanismo nomeado é obrigatório: se estiver indisponível, os comandos são recusados. Um comando na sandbox só pode alterar arquivos no espaço de trabalho (incluindo .git e .vscode) e em temp, e não tem rede a menos que você permita. Ele não lê logins salvos em pastas conhecidas, mas lê outros arquivos que você pode ler. Com Docker, só o espaço de trabalho é compartilhado. Só valem as suas próprias configurações.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'Um comando falhou porque a sandbox mantém a rede desligada. Nada foi executado fora da sandbox. Permitir acesso à rede para os comandos da sandbox? Sem lista de sites ela fica totalmente aberta; limite-a em {0}.',
    'Allow network': 'Permitir rede',
    'Keep it off': 'Manter desligada',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Um comando falhou porque a sandbox só permite alterar arquivos no seu projeto e em pastas temporárias. Nada foi executado fora da sandbox. Você pode desativar a sandbox na configuração {0}.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'A sandbox de comandos não conseguiu iniciar neste computador, então um comando falhou. Nada foi executado fora da sandbox. Você pode desativar a sandbox na configuração {0}.',
    'Turn the sandbox off': 'Desativar a sandbox',
    'Keep it on': 'Manter ativada',
    'What this will do': 'O que isto vai fazer',
    'MCP server: {0}': 'Servidor MCP: {0}',
    'MCP tool: {0}': 'Ferramenta MCP: {0}',
    'Targets named in the arguments: {0}': 'Destinos indicados nos argumentos: {0}',
    'List the configured MCP servers': 'Listar os servidores MCP configurados',
    'Start MCP server {0} and list its tools':
      'Iniciar o servidor MCP {0} e listar as suas ferramentas',
    'Call MCP tool {0} on server {1}': 'Chamar a ferramenta MCP {0} no servidor {1}',
  },
  ru: {
    'Add database connection': 'Добавить подключение к базе данных',
    'Remove database connection': 'Удалить подключение к базе данных',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'Строка подключения для {0}. Она хранится в защищённом хранилище редактора и никогда не показывается модели. Запись в рабочей среде остаётся выключенной.',
    'Connection to remove': 'Подключение для удаления',
    'Database connection removed: {0}': 'Подключение к базе данных удалено: {0}',
    'Database connection saved: {0}': 'Подключение к базе данных сохранено: {0}',
    'Database engine': 'Движок базы данных',
    Development: 'Разработка',
    'Enter a name of up to 200 characters.': 'Введите имя не длиннее 200 символов.',
    'Enter the connection first.': 'Сначала введите подключение.',
    'Enter the path of an existing database file.':
      'Введите путь к существующему файлу базы данных.',
    'Environment (production writes stay switched off)':
      'Среда (запись в рабочей среде остаётся выключенной)',
    'Name of this connection': 'Название этого подключения',
    'No database connections are saved.': 'Нет сохранённых подключений к базам данных.',
    'Path of the {0} database file. The file is opened read-only.':
      'Путь к файлу базы данных {0}. Файл открывается только для чтения.',
    Production: 'Рабочая среда',
    'Run a statement on a database with no read-only mode':
      'Выполнить оператор в базе данных без режима только для чтения',
    Staging: 'Предрелизная среда',
    'The connection must start with one of: {0}':
      'Подключение должно начинаться с одного из префиксов: {0}',
    'The database connection was not saved.': 'Подключение к базе данных не сохранено.',
    'This database has no read-only mode, so every statement is asked.':
      'В этой базе данных нет режима только для чтения, поэтому подтверждение запрашивается для каждого оператора.',
    'This is not a valid connection.': 'Это подключение недопустимо.',
    'Trust this workspace before adding a database connection.':
      'Доверяйте этому рабочему пространству, прежде чем добавлять подключение к базе данных.',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'Сколько секунд может длиться один поиск или список файлов, прежде чем он ответит найденным.',
    'How many files one search may open.': 'Сколько файлов может открыть один поиск.',
    'How much text one search may read in total, in megabytes.':
      'Сколько текста может прочитать один поиск в сумме, в мегабайтах.',
    'How many matching lines a search returns.': 'Сколько совпавших строк возвращает поиск.',
    'Files bigger than this many kilobytes are skipped by a search.':
      'Файлы больше этого числа килобайт поиск пропускает.',
    'The biggest file the read tool opens, in megabytes.':
      'Самый большой файл, который открывает инструмент чтения, в мегабайтах.',
    'How many entries a folder listing returns.': 'Сколько записей возвращает список папки.',
    'How many paths a file-name pattern returns.': 'Сколько путей возвращает шаблон имён файлов.',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'Сколько секунд работает команда, если модель не задала время. Не больше максимального времени команды.',
    'The longest time, in seconds, any command may be given.':
      'Максимальное время в секундах, которое можно дать любой команде.',
    'How many characters of command output are returned to the model.':
      'Сколько символов вывода команды возвращается модели.',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'Сколько диалогов могут выполняться одновременно в одном окне (от 1 до 8). Два запроса в одном диалоге всегда ждут друг друга. Ограничение самого сервера по-прежнему действует. Уменьшение значения не останавливает уже идущие диалоги.',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'Песочница для shell-команд агента. auto (по умолчанию): самая надёжная из доступных на этом компьютере (bubblewrap в Linux, sandbox-exec в macOS, иначе docker, если задан образ). Если ничего нет, как в Windows, команды выполняются с вашими собственными правами, и каждый результат об этом сообщает. off: только ограничения; выбрать это можете только вы. Названный механизм обязателен: если он недоступен, команды отклоняются. Команда в песочнице может менять файлы только в рабочей области (включая .git и .vscode) и в temp, и у неё нет сети, пока вы её не разрешите. Она не читает сохранённые входы в известных папках, но читает другие файлы, доступные вам. С Docker общей остаётся только рабочая область. Учитываются только ваши собственные настройки.',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'Команда не выполнена, потому что песочница отключает сеть. Вне песочницы ничего не запускалось. Разрешить сетевой доступ командам в песочнице? Без списка сайтов сеть полностью открыта; ограничьте её в {0}.',
    'Allow network': 'Разрешить сеть',
    'Keep it off': 'Оставить выключенной',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Команда не выполнена, потому что песочница разрешает менять файлы только в вашем проекте и во временных папках. Вне песочницы ничего не запускалось. Отключить песочницу можно в настройке {0}.',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'Песочница команд не смогла запуститься на этом компьютере, поэтому команда не выполнена. Вне песочницы ничего не запускалось. Отключить песочницу можно в настройке {0}.',
    'Turn the sandbox off': 'Отключить песочницу',
    'Keep it on': 'Оставить включённой',
    'What this will do': 'Что это сделает',
    'MCP server: {0}': 'Сервер MCP: {0}',
    'MCP tool: {0}': 'Инструмент MCP: {0}',
    'Targets named in the arguments: {0}': 'Цели, указанные в аргументах: {0}',
    'List the configured MCP servers': 'Показать настроенные серверы MCP',
    'Start MCP server {0} and list its tools':
      'Запустить сервер MCP {0} и показать его инструменты',
    'Call MCP tool {0} on server {1}': 'Вызвать инструмент MCP {0} на сервере {1}',
  },
  th: {
    'Add database connection': 'เพิ่มการเชื่อมต่อฐานข้อมูล',
    'Remove database connection': 'ลบการเชื่อมต่อฐานข้อมูล',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      'สตริงการเชื่อมต่อสำหรับ {0} เก็บไว้ในที่เก็บความลับของตัวแก้ไขและไม่แสดงให้โมเดลเห็น การเขียนในระบบจริงยังคงปิดอยู่',
    'Connection to remove': 'การเชื่อมต่อที่จะลบ',
    'Database connection removed: {0}': 'ลบการเชื่อมต่อฐานข้อมูลแล้ว: {0}',
    'Database connection saved: {0}': 'บันทึกการเชื่อมต่อฐานข้อมูลแล้ว: {0}',
    'Database engine': 'เอนจินฐานข้อมูล',
    Development: 'การพัฒนา',
    'Enter a name of up to 200 characters.': 'ป้อนชื่อไม่เกิน 200 ตัวอักษร',
    'Enter the connection first.': 'ป้อนการเชื่อมต่อก่อน',
    'Enter the path of an existing database file.': 'ป้อนเส้นทางของไฟล์ฐานข้อมูลที่มีอยู่',
    'Environment (production writes stay switched off)':
      'สภาพแวดล้อม (การเขียนในระบบจริงยังคงปิดอยู่)',
    'Name of this connection': 'ชื่อของการเชื่อมต่อนี้',
    'No database connections are saved.': 'ไม่มีการเชื่อมต่อฐานข้อมูลที่บันทึกไว้',
    'Path of the {0} database file. The file is opened read-only.':
      'เส้นทางของไฟล์ฐานข้อมูล {0} ไฟล์จะเปิดแบบอ่านอย่างเดียว',
    Production: 'ระบบจริง',
    'Run a statement on a database with no read-only mode':
      'รันคำสั่งบนฐานข้อมูลที่ไม่มีโหมดอ่านอย่างเดียว',
    Staging: 'สเตจจิ้ง',
    'The connection must start with one of: {0}':
      'การเชื่อมต่อต้องขึ้นต้นด้วยอย่างใดอย่างหนึ่งดังนี้: {0}',
    'The database connection was not saved.': 'ไม่ได้บันทึกการเชื่อมต่อฐานข้อมูล',
    'This database has no read-only mode, so every statement is asked.':
      'ฐานข้อมูลนี้ไม่มีโหมดอ่านอย่างเดียว จึงต้องถามทุกคำสั่ง',
    'This is not a valid connection.': 'การเชื่อมต่อนี้ไม่ถูกต้อง',
    'Trust this workspace before adding a database connection.':
      'โปรดไว้วางใจพื้นที่ทำงานนี้ก่อนเพิ่มการเชื่อมต่อฐานข้อมูล',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      'ระยะเวลาสูงสุด (วินาที) ของการค้นหาหรือการแสดงรายการไฟล์หนึ่งครั้ง ก่อนจะตอบด้วยสิ่งที่พบ',
    'How many files one search may open.': 'จำนวนไฟล์สูงสุดที่การค้นหาหนึ่งครั้งเปิดได้',
    'How much text one search may read in total, in megabytes.':
      'ปริมาณข้อความรวมที่การค้นหาหนึ่งครั้งอ่านได้ เป็นเมกะไบต์',
    'How many matching lines a search returns.': 'จำนวนบรรทัดที่ตรงกันที่การค้นหาส่งกลับ',
    'Files bigger than this many kilobytes are skipped by a search.':
      'ไฟล์ที่ใหญ่กว่าจำนวนกิโลไบต์นี้จะถูกข้ามในการค้นหา',
    'The biggest file the read tool opens, in megabytes.':
      'ไฟล์ที่ใหญ่ที่สุดที่เครื่องมืออ่านเปิดได้ เป็นเมกะไบต์',
    'How many entries a folder listing returns.': 'จำนวนรายการที่การแสดงรายการโฟลเดอร์ส่งกลับ',
    'How many paths a file-name pattern returns.': 'จำนวนเส้นทางที่รูปแบบชื่อไฟล์ส่งกลับ',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      'ระยะเวลา (วินาที) ที่คำสั่งทำงานเมื่อโมเดลไม่ระบุเวลา จะไม่เกินเวลาสูงสุดของคำสั่ง',
    'The longest time, in seconds, any command may be given.':
      'เวลานานที่สุด (วินาที) ที่คำสั่งใดๆ ได้รับ',
    'How many characters of command output are returned to the model.':
      'จำนวนตัวอักษรของผลลัพธ์คำสั่งที่ส่งกลับให้โมเดล',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      'จำนวนการสนทนาที่รันพร้อมกันได้ในหนึ่งหน้าต่าง (1 ถึง 8) พรอมต์สองรายการในการสนทนาเดียวกันจะรอกันเสมอ ขีดจำกัดของเซิร์ฟเวอร์ยังมีผลอยู่ การลดค่านี้จะไม่หยุดการสนทนาที่กำลังรันอยู่',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      'แซนด์บ็อกซ์สำหรับคำสั่งเชลล์ของเอเจนต์ auto (ค่าเริ่มต้น): ตัวที่แข็งแรงที่สุดที่คอมพิวเตอร์เครื่องนี้มี (bubblewrap บน Linux, sandbox-exec บน macOS ไม่เช่นนั้นใช้ docker เมื่อตั้งอิมเมจไว้) หากไม่มีเลย เช่นบน Windows คำสั่งจะทำงานด้วยสิทธิ์ของคุณเอง และผลลัพธ์ทุกครั้งจะแจ้งเรื่องนี้ off: จำกัดขอบเขตเท่านั้น และมีแต่คุณเท่านั้นที่เลือกได้ ต้องใช้กลไกที่ระบุชื่อ: หากใช้ไม่ได้ คำสั่งจะถูกปฏิเสธ คำสั่งในแซนด์บ็อกซ์แก้ไขไฟล์ได้เฉพาะในเวิร์กสเปซ (รวม .git และ .vscode) และ temp และไม่มีเครือข่ายเว้นแต่คุณอนุญาต อ่านข้อมูลล็อกอินที่บันทึกในโฟลเดอร์ที่รู้จักไม่ได้ แต่อ่านไฟล์อื่นที่คุณอ่านได้ เมื่อใช้ Docker จะแชร์เฉพาะเวิร์กสเปซ นับเฉพาะการตั้งค่าของคุณเอง',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      'คำสั่งล้มเหลวเพราะแซนด์บ็อกซ์ปิดเครือข่ายไว้ ไม่มีอะไรทำงานนอกแซนด์บ็อกซ์ อนุญาตให้คำสั่งในแซนด์บ็อกซ์ใช้เครือข่ายหรือไม่ หากไม่มีรายการเว็บไซต์ เครือข่ายจะเปิดเต็มที่ จำกัดได้ใน {0}',
    'Allow network': 'อนุญาตเครือข่าย',
    'Keep it off': 'คงปิดไว้',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'คำสั่งล้มเหลวเพราะแซนด์บ็อกซ์อนุญาตให้แก้ไขไฟล์ได้เฉพาะในโปรเจกต์และโฟลเดอร์ชั่วคราวของคุณ ไม่มีอะไรทำงานนอกแซนด์บ็อกซ์ คุณปิดแซนด์บ็อกซ์ได้ในการตั้งค่า {0}',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      'แซนด์บ็อกซ์คำสั่งเริ่มทำงานไม่ได้บนคอมพิวเตอร์เครื่องนี้ คำสั่งจึงล้มเหลว ไม่มีอะไรทำงานนอกแซนด์บ็อกซ์ คุณปิดแซนด์บ็อกซ์ได้ในการตั้งค่า {0}',
    'Turn the sandbox off': 'ปิดแซนด์บ็อกซ์',
    'Keep it on': 'คงเปิดไว้',
    'What this will do': 'สิ่งที่จะเกิดขึ้น',
    'MCP server: {0}': 'เซิร์ฟเวอร์ MCP: {0}',
    'MCP tool: {0}': 'เครื่องมือ MCP: {0}',
    'Targets named in the arguments: {0}': 'เป้าหมายที่ระบุในอาร์กิวเมนต์: {0}',
    'List the configured MCP servers': 'แสดงรายการเซิร์ฟเวอร์ MCP ที่ตั้งค่าไว้',
    'Start MCP server {0} and list its tools': 'เริ่มเซิร์ฟเวอร์ MCP {0} และแสดงรายการเครื่องมือ',
    'Call MCP tool {0} on server {1}': 'เรียกใช้เครื่องมือ MCP {0} บนเซิร์ฟเวอร์ {1}',
  },
  zh: {
    'Add database connection': '添加数据库连接',
    'Remove database connection': '移除数据库连接',
    'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.':
      '{0} 的连接字符串。它保存在编辑器的密钥存储中，绝不会展示给模型。生产环境的写入仍保持关闭。',
    'Connection to remove': '要移除的连接',
    'Database connection removed: {0}': '已移除数据库连接：{0}',
    'Database connection saved: {0}': '已保存数据库连接：{0}',
    'Database engine': '数据库引擎',
    Development: '开发',
    'Enter a name of up to 200 characters.': '请输入不超过 200 个字符的名称。',
    'Enter the connection first.': '请先输入连接。',
    'Enter the path of an existing database file.': '请输入已有数据库文件的路径。',
    'Environment (production writes stay switched off)': '环境（生产环境的写入仍保持关闭）',
    'Name of this connection': '此连接的名称',
    'No database connections are saved.': '没有已保存的数据库连接。',
    'Path of the {0} database file. The file is opened read-only.':
      '{0} 数据库文件的路径。该文件以只读方式打开。',
    Production: '生产',
    'Run a statement on a database with no read-only mode': '在没有只读模式的数据库上执行语句',
    Staging: '预发布',
    'The connection must start with one of: {0}': '连接必须以下列之一开头：{0}',
    'The database connection was not saved.': '数据库连接未保存。',
    'This database has no read-only mode, so every statement is asked.':
      '此数据库没有只读模式，因此每条语句都会先询问。',
    'This is not a valid connection.': '此连接无效。',
    'Trust this workspace before adding a database connection.':
      '添加数据库连接前，请先信任此工作区。',
    'How long one search or file listing may run, in seconds, before it answers with what it has.':
      '单次搜索或文件列表最多运行多少秒，超时后返回已找到的内容。',
    'How many files one search may open.': '单次搜索最多可打开多少个文件。',
    'How much text one search may read in total, in megabytes.':
      '单次搜索最多可读取的文本总量（MB）。',
    'How many matching lines a search returns.': '搜索返回的匹配行数上限。',
    'Files bigger than this many kilobytes are skipped by a search.':
      '大于此千字节数的文件会被搜索跳过。',
    'The biggest file the read tool opens, in megabytes.': '读取工具可打开的最大文件（MB）。',
    'How many entries a folder listing returns.': '文件夹列表返回的条目数上限。',
    'How many paths a file-name pattern returns.': '文件名模式返回的路径数上限。',
    'How long a command runs, in seconds, when the model gives no time. It never exceeds the maximum command time.':
      '模型未指定时间时命令运行的秒数，不会超过命令最长时间。',
    'The longest time, in seconds, any command may be given.': '任何命令可获得的最长时间（秒）。',
    'How many characters of command output are returned to the model.':
      '返回给模型的命令输出字符数。',
    "How many conversations may run at the same time in one window (1 to 8). Two prompts in the same conversation always wait for each other. The server's own limit still applies. Lowering this never stops a running conversation.":
      '单个窗口中可同时运行的对话数量（1 到 8）。同一对话中的两条提示始终依次执行。服务器自身的上限仍然有效。调低此值不会停止正在运行的对话。',
    'Sandbox for agent shell commands. auto (default): the strongest one this computer has (bubblewrap on Linux, sandbox-exec on macOS, else docker when an image is set). With none available, such as on Windows, commands run with your own permissions and each result says so. off: bounded only; only you can choose it. A named mechanism is required: commands are refused if it is unavailable. A sandboxed command can change files only in the workspace (including .git and .vscode) and in temp, and has no network unless you allow it. It cannot read saved logins in known folders, but it can read other files you can read. With Docker, only the workspace is shared. Only your own settings count.':
      '代理 shell 命令的沙盒。auto(默认):使用此电脑上最强的一种(Linux 上为 bubblewrap,macOS 上为 sandbox-exec,否则在设置了镜像时使用 docker)。如果都没有,例如在 Windows 上,命令将以你自己的权限运行,每条结果都会说明这一点。off:仅有限制;只有你本人可以选择。指定名称的机制是必需的:不可用时命令会被拒绝。沙盒中的命令只能修改工作区(包括 .git 和 .vscode)和 temp 中的文件,且除非你允许,否则没有网络。它无法读取已知文件夹中保存的登录信息,但可以读取你能读取的其他文件。使用 Docker 时只共享工作区。只有你自己的设置有效。',
    'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.':
      '命令失败,因为沙盒关闭了网络。没有任何内容在沙盒之外运行。是否允许沙盒中的命令访问网络?没有站点列表时网络完全开放;可在 {0} 中加以限制。',
    'Allow network': '允许网络',
    'Keep it off': '保持关闭',
    'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      '命令失败,因为沙盒只允许命令修改你的项目和临时文件夹中的文件。没有任何内容在沙盒之外运行。你可以在设置 {0} 中关闭沙盒。',
    'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.':
      '命令沙盒无法在此电脑上启动,因此命令失败。没有任何内容在沙盒之外运行。你可以在设置 {0} 中关闭沙盒。',
    'Turn the sandbox off': '关闭沙盒',
    'Keep it on': '保持开启',
    'What this will do': '这将执行的操作',
    'MCP server: {0}': 'MCP 服务器：{0}',
    'MCP tool: {0}': 'MCP 工具：{0}',
    'Targets named in the arguments: {0}': '参数中指定的目标：{0}',
    'List the configured MCP servers': '列出已配置的 MCP 服务器',
    'Start MCP server {0} and list its tools': '启动 MCP 服务器 {0} 并列出其工具',
    'Call MCP tool {0} on server {1}': '调用服务器 {1} 上的 MCP 工具 {0}',
  },
};
