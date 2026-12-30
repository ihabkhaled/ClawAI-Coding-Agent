// The pages drawn inside the chat panel. One row per message, in the order of `locales`.
const locales = ['ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'ja', 'pt', 'ru', 'th', 'zh'];

const rows = {
  Account:
    'الحساب|Konto|Cuenta|حساب کاربری|Compte|खाता|Profilo|アカウント|Conta|Учётная запись|บัญชี|账户',
  Email:
    'البريد الإلكتروني|E-Mail|Correo|ایمیل|E-mail|ईमेल|E-mail|メール|E-mail|Эл. почта|อีเมล|邮箱',
  Models: 'النماذج|Modelle|Modelos|مدل‌ها|Modèles|मॉडल|Modelli|モデル|Modelos|Модели|โมเดล|模型',
  'Default model':
    'النموذج الافتراضي|Standardmodell|Modelo predeterminado|مدل پیش‌فرض|Modèle par défaut|डिफ़ॉल्ट मॉडल|Modello predefinito|既定のモデル|Modelo padrão|Модель по умолчанию|โมเดลเริ่มต้น|默认模型',
  'Output style':
    'نمط الإخراج|Ausgabestil|Estilo de salida|سبک خروجی|Style de sortie|आउटपुट शैली|Stile di output|出力スタイル|Estilo de saída|Стиль вывода|รูปแบบผลลัพธ์|输出风格',
  Connections:
    'الاتصالات|Verbindungen|Conexiones|اتصال‌ها|Connexions|कनेक्शन|Connessioni|接続|Conexões|Подключения|การเชื่อมต่อ|连接',
  Server:
    'الخادم|Serveradresse|Servidor|سرور|Serveur|सर्वर|Indirizzo server|サーバー|Servidor|Сервер|เซิร์ฟเวอร์|服务器',
  'All settings':
    'كل الإعدادات|Alle Einstellungen|Todos los ajustes|همه تنظیمات|Tous les paramètres|सभी सेटिंग|Tutte le impostazioni|すべての設定|Todas as configurações|Все настройки|การตั้งค่าทั้งหมด|所有设置',
  'Where ClawAI runs':
    'مكان تشغيل ClawAI|Wo ClawAI läuft|Dónde se ejecuta ClawAI|محل اجرای ClawAI|Où ClawAI s’exécute|ClawAI कहाँ चलता है|Dove viene eseguito ClawAI|ClawAI の実行場所|Onde o ClawAI roda|Где работает ClawAI|ClawAI ทำงานที่ไหน|ClawAI 运行位置',
  Backend:
    'الخلفية|Backend-Dienst|Servidor de API|بک‌اند|Serveur d’API|बैकएंड|Servizio backend|バックエンド|Servidor de API|Бэкенд|แบ็กเอนด์|后端',
  Frontend:
    'الواجهة|Weboberfläche|Aplicación web|فرانت‌اند|Application web|फ्रंटएंड|Interfaccia web|フロントエンド|Aplicativo web|Веб-приложение|ฟรอนต์เอนด์|前端',
  'Passwords never enter VS Code.':
    'كلمات المرور لا تدخل VS Code أبدًا.|Passwörter gelangen nie in VS Code.|Las contraseñas nunca entran en VS Code.|گذرواژه‌ها هرگز وارد VS Code نمی‌شوند.|Les mots de passe n’entrent jamais dans VS Code.|पासवर्ड कभी VS Code में नहीं आते।|Le password non entrano mai in VS Code.|パスワードが VS Code に入力されることはありません。|As senhas nunca entram no VS Code.|Пароли никогда не попадают в VS Code.|รหัสผ่านไม่เคยเข้าสู่ VS Code|密码绝不会进入 VS Code。',
  Permissions:
    'الأذونات|Berechtigungen|Permisos|مجوزها|Autorisations|अनुमतियाँ|Autorizzazioni|権限|Permissões|Разрешения|สิทธิ์|权限',
  'Blocked commands':
    'الأوامر المحظورة|Gesperrte Befehle|Comandos bloqueados|فرمان‌های مسدود|Commandes bloquées|अवरुद्ध कमांड|Comandi bloccati|ブロックするコマンド|Comandos bloqueados|Запрещённые команды|คำสั่งที่ถูกบล็อก|已阻止的命令',
  'Allowed web hosts':
    'مضيفو الويب المسموحون|Erlaubte Web-Hosts|Hosts web permitidos|میزبان‌های مجاز وب|Hôtes web autorisés|अनुमत वेब होस्ट|Host web consentiti|許可する Web ホスト|Hosts web permitidos|Разрешённые веб-узлы|โฮสต์เว็บที่อนุญาต|允许的网络主机',
  'Edit in settings':
    'التعديل في الإعدادات|In den Einstellungen bearbeiten|Editar en ajustes|ویرایش در تنظیمات|Modifier dans les paramètres|सेटिंग में बदलें|Modifica nelle impostazioni|設定で編集|Editar nas configurações|Изменить в настройках|แก้ไขในการตั้งค่า|在设置中编辑',
  'Show usage':
    'عرض الاستخدام|Nutzung anzeigen|Ver consumo|نمایش میزان مصرف|Voir la consommation|उपयोग देखें|Mostra utilizzo|使用状況を表示|Ver consumo|Показать расход|ดูการใช้งาน|查看用量',
  'Untitled conversation':
    'محادثة بلا عنوان|Unbenannte Unterhaltung|Conversación sin título|گفت‌وگوی بدون عنوان|Conversation sans titre|बिना शीर्षक की बातचीत|Conversazione senza titolo|無題の会話|Conversa sem título|Беседа без названия|บทสนทนาไม่มีชื่อ|未命名对话',
  'Search chats':
    'البحث في المحادثات|Chats durchsuchen|Buscar chats|جست‌وجوی گفت‌وگوها|Rechercher des discussions|चैट खोजें|Cerca chat|チャットを検索|Pesquisar chats|Поиск по чатам|ค้นหาแชต|搜索聊天',
  Earlier:
    'سابقًا|Früher|Anteriores|قبلی‌ها|Plus tôt|पहले के|Precedenti|以前|Anteriores|Ранее|ก่อนหน้านี้|更早',
  'No recent conversations':
    'لا توجد محادثات حديثة|Keine letzten Unterhaltungen|No hay conversaciones recientes|گفت‌وگوی اخیری نیست|Aucune conversation récente|कोई हाल की बातचीत नहीं|Nessuna conversazione recente|最近の会話はありません|Nenhuma conversa recente|Нет недавних бесед|ไม่มีบทสนทนาล่าสุด|没有最近的对话',
  'Archived chats':
    'المحادثات المؤرشفة|Archivierte Chats|Chats archivados|گفت‌وگوهای بایگانی‌شده|Discussions archivées|संग्रहीत चैट|Chat archiviate|アーカイブしたチャット|Chats arquivados|Архивные чаты|แชตที่เก็บถาวร|已归档的聊天',
  Rewind:
    'الرجوع|Zurückspulen|Rebobinar|بازگشت|Revenir en arrière|पीछे जाएँ|Riavvolgi|巻き戻し|Retroceder|Откат|ย้อนกลับ|回退',
  'Restoring files rewrites the workspace. Restoring chat removes later messages.':
    'استعادة الملفات تعيد كتابة مساحة العمل. واستعادة المحادثة تزيل الرسائل اللاحقة.|Das Wiederherstellen von Dateien überschreibt den Arbeitsbereich. Das Wiederherstellen des Chats entfernt spätere Nachrichten.|Restaurar archivos reescribe el espacio de trabajo. Restaurar el chat elimina los mensajes posteriores.|بازیابی فایل‌ها فضای کاری را بازنویسی می‌کند. بازیابی گفت‌وگو پیام‌های بعدی را حذف می‌کند.|Restaurer les fichiers réécrit l’espace de travail. Restaurer la discussion supprime les messages suivants.|फ़ाइलें बहाल करने से वर्कस्पेस दोबारा लिखा जाता है। चैट बहाल करने से बाद के संदेश हटते हैं।|Il ripristino dei file riscrive l’area di lavoro. Il ripristino della chat rimuove i messaggi successivi.|ファイルの復元はワークスペースを書き換えます。チャットの復元はそれ以降のメッセージを削除します。|Restaurar arquivos reescreve o espaço de trabalho. Restaurar o chat remove as mensagens posteriores.|Восстановление файлов перезаписывает рабочую область. Восстановление чата удаляет более поздние сообщения.|การกู้คืนไฟล์จะเขียนพื้นที่ทำงานใหม่ การกู้คืนแชตจะลบข้อความหลังจากนั้น|恢复文件会改写工作区。恢复聊天会删除之后的消息。',
  'Restore…':
    'استعادة…|Wiederherstellen…|Restaurar…|بازیابی…|Restaurer…|बहाल करें…|Ripristina…|復元…|Restaurar…|Восстановить…|กู้คืน…|恢复…',
  'Needs you':
    'بانتظارك|Braucht dich|Te necesita|منتظر شما|En attente de vous|आपकी ज़रूरत है|Richiede te|対応が必要|Precisa de você|Ждёт вас|รอคุณ|需要你处理',
  'Review findings':
    'ملاحظات المراجعة|Prüfergebnisse|Hallazgos de la revisión|یافته‌های بازبینی|Résultats de la revue|समीक्षा के निष्कर्ष|Risultati della revisione|レビュー指摘|Achados da revisão|Замечания проверки|ผลการตรวจ|审查发现',
  'No findings reported':
    'لم يُبلَّغ عن ملاحظات|Keine Befunde gemeldet|No se han notificado hallazgos|یافته‌ای گزارش نشده است|Aucun résultat signalé|कोई निष्कर्ष नहीं|Nessun risultato segnalato|指摘はありません|Nenhum achado relatado|Замечаний нет|ไม่มีรายงานผล|没有发现问题',
  Clear: 'مسح|Leeren|Borrar|پاک کردن|Effacer|साफ़ करें|Cancella|消去|Limpar|Очистить|ล้าง|清除',
  'Delivered files':
    'الملفات المسلَّمة|Gelieferte Dateien|Archivos entregados|فایل‌های تحویلی|Fichiers livrés|दी गई फ़ाइलें|File consegnati|作成されたファイル|Arquivos entregues|Готовые файлы|ไฟล์ที่ส่งมอบ|交付的文件',
  'Show in folder':
    'إظهار في المجلد|Im Ordner anzeigen|Mostrar en la carpeta|نمایش در پوشه|Afficher dans le dossier|फ़ोल्डर में दिखाएँ|Mostra nella cartella|フォルダーで表示|Mostrar na pasta|Показать в папке|แสดงในโฟลเดอร์|在文件夹中显示',
  'No files delivered yet':
    'لم تُسلَّم ملفات بعد|Noch keine Dateien geliefert|Aún no se han entregado archivos|هنوز فایلی تحویل نشده است|Aucun fichier livré pour l’instant|अभी कोई फ़ाइल नहीं|Nessun file consegnato|まだファイルはありません|Nenhum arquivo entregue ainda|Файлов пока нет|ยังไม่มีไฟล์|尚未交付文件',
  'Plugins and MCP':
    'الإضافات وMCP|Plugins und MCP|Complementos y MCP|افزونه‌ها و MCP|Extensions et MCP|प्लगइन और MCP|Plugin e MCP|プラグインと MCP|Plugins e MCP|Плагины и MCP|ปลั๊กอินและ MCP|插件与 MCP',
  On: 'مفعّل|Ein|Activado|روشن|Activé|चालू|Attivo|オン|Ativado|Вкл.|เปิด|开',
  Off: 'متوقف|Aus|Desactivado|خاموش|Désactivé|बंद|Disattivato|オフ|Desativado|Выкл.|ปิด|关',
  'MCP servers':
    'خوادم MCP|MCP-Server|Servidores MCP|سرورهای MCP|Serveurs MCP|MCP सर्वर|Server MCP|MCP サーバー|Servidores MCP|Серверы MCP|เซิร์ฟเวอร์ MCP|MCP 服务器',
  'Manage plugins':
    'إدارة الإضافات|Plugins verwalten|Gestionar complementos|مدیریت افزونه‌ها|Gérer les extensions|प्लगइन प्रबंधित करें|Gestisci plugin|プラグインを管理|Gerenciar plugins|Управление плагинами|จัดการปลั๊กอิน|管理插件',
  'Browse marketplace':
    'تصفّح المتجر|Marktplatz durchsuchen|Explorar el mercado|مرور بازار|Parcourir la place de marché|मार्केटप्लेस देखें|Sfoglia il marketplace|マーケットを見る|Explorar o mercado|Открыть магазин|เรียกดูตลาด|浏览市场',
  'Pair with phone':
    'الاقتران بالهاتف|Mit Telefon koppeln|Vincular el teléfono|جفت‌سازی با تلفن|Associer un téléphone|फ़ोन से जोड़ें|Abbina il telefono|スマートフォンとペアリング|Parear com o celular|Связать с телефоном|จับคู่กับโทรศัพท์|与手机配对',
  'Open the ClawAI app and enter the code.':
    'افتح تطبيق ClawAI وأدخل الرمز.|Öffne die ClawAI-App und gib den Code ein.|Abre la app de ClawAI e introduce el código.|برنامه ClawAI را باز کنید و کد را وارد کنید.|Ouvrez l’application ClawAI et saisissez le code.|ClawAI ऐप खोलें और कोड डालें।|Apri l’app ClawAI e inserisci il codice.|ClawAI アプリを開いてコードを入力してください。|Abra o app ClawAI e digite o código.|Откройте приложение ClawAI и введите код.|เปิดแอป ClawAI แล้วป้อนรหัส|打开 ClawAI 应用并输入代码。',
  'Show pairing code':
    'عرض رمز الاقتران|Kopplungscode anzeigen|Mostrar código de vinculación|نمایش کد جفت‌سازی|Afficher le code d’association|पेयरिंग कोड दिखाएँ|Mostra codice di abbinamento|ペアリングコードを表示|Mostrar código de pareamento|Показать код|แสดงรหัสจับคู่|显示配对码',
  'Agents and runs':
    'الوكلاء وعمليات التشغيل|Agenten und Läufe|Agentes y ejecuciones|عامل‌ها و اجراها|Agents et exécutions|एजेंट और रन|Agenti ed esecuzioni|エージェントと実行|Agentes e execuções|Агенты и запуски|เอเจนต์และการทำงาน|智能体与运行',
  Pages:
    'الصفحات|Seiten|Páginas|صفحه‌ها|Pages du panneau|पेज|Pagine|ページ|Páginas|Страницы|หน้า|页面',
  Back: 'رجوع|Zurück|Atrás|برگشت|Retour|वापस|Indietro|戻る|Voltar|Назад|กลับ|返回',
};

export const panelPagesTranslations = Object.fromEntries(
  locales.map((locale, index) => [
    locale,
    Object.fromEntries(
      Object.entries(rows).map(([message, values]) => [message, values.split('|')[index]]),
    ),
  ]),
);
