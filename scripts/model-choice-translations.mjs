// The picked model that is gone, and the file a chat answer is having made.
const MESSAGES = [
  'not available',
  'Save as…',
  'The file from the chat could not be fetched: {0} You can get it from your files on the web.',
  'Your {0} file is ready.',
  'Your picked model {0} is not available now. Pick another model: nothing is sent to a different one.',
];

const table = (translated) =>
  Object.fromEntries(MESSAGES.map((message, index) => [message, translated[index]]));

export const modelChoiceTranslations = {
  ar: table([
    'غير متاح',
    'حفظ باسم…',
    'تعذّر جلب الملف من الدردشة: {0} يمكنك الحصول عليه من ملفاتك على الويب.',
    'ملف {0} جاهز.',
    'النموذج الذي اخترته {0} غير متاح الآن. اختر نموذجًا آخر: لن يُرسل أي شيء إلى نموذج مختلف.',
  ]),
  de: table([
    'nicht verfügbar',
    'Speichern unter…',
    'Die Datei aus dem Chat konnte nicht abgerufen werden: {0} Sie finden sie in Ihren Dateien im Web.',
    'Ihre {0}-Datei ist fertig.',
    'Ihr gewähltes Modell {0} ist derzeit nicht verfügbar. Wählen Sie ein anderes Modell: An ein anderes wird nichts gesendet.',
  ]),
  es: table([
    'no disponible',
    'Guardar como…',
    'No se pudo obtener el archivo del chat: {0} Puede obtenerlo en sus archivos en la web.',
    'Su archivo {0} está listo.',
    'El modelo que eligió, {0}, no está disponible ahora. Elija otro modelo: no se envía nada a uno distinto.',
  ]),
  fa: table([
    'در دسترس نیست',
    'ذخیره با نام…',
    'دریافت فایل گفتگو ممکن نشد: {0} می‌توانید آن را از فایل‌های خود در وب بگیرید.',
    'فایل {0} شما آماده است.',
    'مدل انتخابی شما {0} اکنون در دسترس نیست. مدل دیگری انتخاب کنید: چیزی به مدل دیگری فرستاده نمی‌شود.',
  ]),
  fr: table([
    'non disponible',
    'Enregistrer sous…',
    'Impossible de récupérer le fichier du chat : {0} Vous le trouverez dans vos fichiers sur le web.',
    'Votre fichier {0} est prêt.',
    'Le modèle choisi, {0}, n’est pas disponible pour le moment. Choisissez-en un autre : rien n’est envoyé à un modèle différent.',
  ]),
  hi: table([
    'उपलब्ध नहीं',
    'इस रूप में सहेजें…',
    'चैट की फ़ाइल लाई नहीं जा सकी: {0} आप इसे वेब पर अपनी फ़ाइलों से ले सकते हैं।',
    'आपकी {0} फ़ाइल तैयार है।',
    'आपका चुना हुआ मॉडल {0} अभी उपलब्ध नहीं है। कोई दूसरा मॉडल चुनें: किसी अन्य मॉडल को कुछ नहीं भेजा जाता।',
  ]),
  it: table([
    'non disponibile',
    'Salva con nome…',
    'Impossibile recuperare il file dalla chat: {0} Puoi trovarlo tra i tuoi file sul web.',
    'Il tuo file {0} è pronto.',
    'Il modello scelto {0} non è disponibile ora. Scegline un altro: nulla viene inviato a un modello diverso.',
  ]),
  ja: table([
    '利用できません',
    '名前を付けて保存…',
    'チャットのファイルを取得できませんでした: {0} Web のファイル一覧から取得できます。',
    '{0} ファイルの準備ができました。',
    '選択したモデル {0} は現在利用できません。別のモデルを選んでください。別のモデルには何も送信されません。',
  ]),
  pt: table([
    'não disponível',
    'Salvar como…',
    'Não foi possível obter o arquivo do chat: {0} Você pode obtê-lo nos seus arquivos na web.',
    'Seu arquivo {0} está pronto.',
    'O modelo escolhido, {0}, não está disponível agora. Escolha outro modelo: nada é enviado a um modelo diferente.',
  ]),
  ru: table([
    'недоступна',
    'Сохранить как…',
    'Не удалось получить файл из чата: {0} Его можно взять в своих файлах на сайте.',
    'Ваш файл {0} готов.',
    'Выбранная модель {0} сейчас недоступна. Выберите другую: другой модели ничего не отправляется.',
  ]),
  th: table([
    'ไม่พร้อมใช้งาน',
    'บันทึกเป็น…',
    'ดึงไฟล์จากแชตไม่ได้: {0} คุณรับได้จากไฟล์ของคุณบนเว็บ',
    'ไฟล์ {0} ของคุณพร้อมแล้ว',
    'โมเดลที่คุณเลือก {0} ใช้งานไม่ได้ในขณะนี้ โปรดเลือกโมเดลอื่น จะไม่มีการส่งสิ่งใดไปยังโมเดลอื่นเอง',
  ]),
  zh: table([
    '不可用',
    '另存为…',
    '无法获取聊天中的文件：{0} 您可以在网页版的文件中获取它。',
    '您的 {0} 文件已就绪。',
    '您选择的模型 {0} 目前不可用。请选择其他模型：不会向别的模型发送任何内容。',
  ]),
};
