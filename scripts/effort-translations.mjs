// Effort level names and the line said under an answer whose model lacks the picked level.
// The level words are the web app's own, so both products name a level the same way.
export const effortTranslations = {
  ar: {
    Low: 'منخفض',
    Medium: 'متوسط',
    High: 'عالٍ',
    Max: 'الأقصى',
    Ultra: 'فائق',
    xHigh: 'عالٍ جدًا',
    'Run size': 'حجم التشغيل',
    'Model effort': 'جهد النموذج',
    'How hard the model thinks. Higher costs more.': 'مقدار تفكير النموذج. المستوى الأعلى أغلى.',
    Instant: 'فوري',
    'run size': 'حجم التشغيل',
    'model effort': 'جهد النموذج',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'مقدار تفكير النموذج نفسه قبل الإجابة. فوري إلى أن تختار، ولا يُرسل شيء قبل اختيارك. المستويات الأعلى تستهلك رموزًا أكثر. لا يغيّر حجم التشغيل أبدًا. يعمل فقط عندما يفعّل خادم ClawAI لديك خيار الجهد.',
    'The selected model has no {0} effort, so it used {1}.':
      'النموذج المحدد لا يدعم مستوى الجهد {0}، فاستخدم {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'النموذج المحدد لا يدعم مستوى الجهد {0}، فأجاب كالمعتاد.',
  },
  de: {
    Low: 'Niedrig',
    Medium: 'Mittel',
    High: 'Hoch',
    Max: 'Maximal',
    Ultra: 'Ultra',
    xHigh: 'Sehr hoch',
    'Run size': 'Laufumfang',
    'Model effort': 'Denkaufwand des Modells',
    'How hard the model thinks. Higher costs more.':
      'Wie gründlich das Modell nachdenkt. Höher kostet mehr.',
    Instant: 'Sofort',
    'run size': 'Laufumfang',
    'model effort': 'Denkaufwand des Modells',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'Wie gründlich das Modell selbst vor der Antwort nachdenkt. Sofort, bis Sie wählen, und vorher wird nichts gesendet. Höhere Stufen kosten mehr Tokens. Der Laufumfang ändert sich dadurch nie. Wirkt nur, wenn Ihr ClawAI-Server die Auswahl aktiviert hat.',
    'The selected model has no {0} effort, so it used {1}.':
      'Das gewählte Modell kennt die Denkstufe {0} nicht und nutzte {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'Das gewählte Modell kennt die Denkstufe {0} nicht und antwortete wie gewohnt.',
  },
  es: {
    Low: 'Bajo',
    Medium: 'Medio',
    High: 'Alto',
    Max: 'Máximo',
    Ultra: 'Ultra',
    xHigh: 'Muy alto',
    'Run size': 'Tamaño de ejecución',
    'Model effort': 'Esfuerzo del modelo',
    'How hard the model thinks. Higher costs more.':
      'Cuánto razona el modelo. Más alto cuesta más.',
    Instant: 'Instantáneo',
    'run size': 'tamaño de ejecución',
    'model effort': 'esfuerzo del modelo',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'Cuánto razona el propio modelo antes de responder. Instantáneo hasta que elijas, y no se envía nada hasta entonces. Los niveles altos cuestan más tokens. Nunca cambia el tamaño de ejecución. Solo se aplica si tu servidor ClawAI tiene activada la opción.',
    'The selected model has no {0} effort, so it used {1}.':
      'El modelo elegido no tiene el nivel de esfuerzo {0}, así que usó {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'El modelo elegido no tiene el nivel de esfuerzo {0}, así que respondió como siempre.',
  },
  fa: {
    Low: 'کم',
    Medium: 'متوسط',
    High: 'زیاد',
    Max: 'حداکثر',
    Ultra: 'اولترا',
    xHigh: 'خیلی زیاد',
    'Run size': 'اندازه اجرا',
    'Model effort': 'تلاش مدل',
    'How hard the model thinks. Higher costs more.': 'میزان فکر کردن مدل. سطح بالاتر گران‌تر است.',
    Instant: 'فوری',
    'run size': 'اندازه اجرا',
    'model effort': 'تلاش مدل',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'میزان فکر کردن خود مدل پیش از پاسخ. تا وقتی انتخاب نکنید فوری است و چیزی فرستاده نمی‌شود. سطوح بالاتر توکن بیشتری مصرف می‌کنند. اندازه اجرا را هرگز تغییر نمی‌دهد. فقط وقتی سرور ClawAI شما این انتخاب را روشن کرده باشد اثر دارد.',
    'The selected model has no {0} effort, so it used {1}.':
      'مدل انتخابی سطح تلاش {0} ندارد و از {1} استفاده کرد.',
    'The selected model has no {0} effort, so it answered as usual.':
      'مدل انتخابی سطح تلاش {0} ندارد و مثل همیشه پاسخ داد.',
  },
  fr: {
    Low: 'Faible',
    Medium: 'Moyen',
    High: 'Élevé',
    Max: 'Max',
    Ultra: 'Ultra',
    xHigh: 'Très élevé',
    'Run size': 'Taille de l’exécution',
    'Model effort': 'Effort du modèle',
    'How hard the model thinks. Higher costs more.':
      'À quel point le modèle réfléchit. Plus haut coûte plus.',
    Instant: 'Instantané',
    'run size': 'taille de l’exécution',
    'model effort': 'effort du modèle',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'À quel point le modèle lui-même réfléchit avant de répondre. Instantané tant que vous n’avez pas choisi, et rien n’est envoyé avant. Les niveaux élevés coûtent plus de jetons. La taille de l’exécution ne change jamais. N’agit que si votre serveur ClawAI a activé ce choix.',
    'The selected model has no {0} effort, so it used {1}.':
      "Le modèle choisi n'a pas l'effort {0} ; il a utilisé {1}.",
    'The selected model has no {0} effort, so it answered as usual.':
      "Le modèle choisi n'a pas l'effort {0} ; il a répondu comme d'habitude.",
  },
  hi: {
    Low: 'कम',
    Medium: 'मध्यम',
    High: 'उच्च',
    Max: 'अधिकतम',
    Ultra: 'अल्ट्रा',
    xHigh: 'बहुत उच्च',
    'Run size': 'रन का आकार',
    'Model effort': 'मॉडल का प्रयास',
    'How hard the model thinks. Higher costs more.': 'मॉडल कितना सोचता है। ऊँचा स्तर महँगा है।',
    Instant: 'तुरंत',
    'run size': 'रन का आकार',
    'model effort': 'मॉडल का प्रयास',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'जवाब से पहले मॉडल खुद कितना सोचता है। आपके चुनने तक तुरंत, और तब तक कुछ नहीं भेजा जाता। ऊँचे स्तर अधिक टोकन लेते हैं। रन का आकार कभी नहीं बदलता। तभी लागू होता है जब आपके ClawAI सर्वर पर यह विकल्प चालू हो।',
    'The selected model has no {0} effort, so it used {1}.':
      'चुने गए मॉडल में {0} प्रयास स्तर नहीं है, इसलिए {1} इस्तेमाल हुआ।',
    'The selected model has no {0} effort, so it answered as usual.':
      'चुने गए मॉडल में {0} प्रयास स्तर नहीं है, इसलिए इसने सामान्य रूप से जवाब दिया।',
  },
  it: {
    Low: 'Basso',
    Medium: 'Medio',
    High: 'Alto',
    Max: 'Massimo',
    Ultra: 'Ultra',
    xHigh: 'Molto alto',
    'Run size': 'Dimensione dell’esecuzione',
    'Model effort': 'Impegno del modello',
    'How hard the model thinks. Higher costs more.':
      'Quanto ragiona il modello. Più alto costa di più.',
    Instant: 'Istantaneo',
    'run size': 'dimensione dell’esecuzione',
    'model effort': 'impegno del modello',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'Quanto ragiona il modello stesso prima di rispondere. Istantaneo finché non scegli, e prima non viene inviato nulla. I livelli alti costano più token. Non cambia mai la dimensione dell’esecuzione. Vale solo se il tuo server ClawAI ha attivato la scelta.',
    'The selected model has no {0} effort, so it used {1}.':
      'Il modello scelto non ha il livello di impegno {0}, quindi ha usato {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'Il modello scelto non ha il livello di impegno {0}, quindi ha risposto come al solito.',
  },
  ja: {
    Low: '低',
    Medium: '中',
    High: '高',
    Max: '最大',
    Ultra: 'ウルトラ',
    xHigh: '特高',
    'Run size': '実行の規模',
    'Model effort': 'モデルの思考レベル',
    'How hard the model thinks. Higher costs more.':
      'モデルがどれだけ考えるか。高いほど料金が増えます。',
    Instant: '即時',
    'run size': '実行の規模',
    'model effort': 'モデルの思考レベル',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      '回答前にモデル自身がどれだけ考えるか。選ぶまでは即時で、何も送信されません。高いレベルほど多くのトークンを使います。実行の規模は変わりません。ClawAI サーバーでこの選択が有効な場合にのみ反映されます。',
    'The selected model has no {0} effort, so it used {1}.':
      '選択したモデルには思考レベル {0} がないため、{1} を使いました。',
    'The selected model has no {0} effort, so it answered as usual.':
      '選択したモデルには思考レベル {0} がないため、通常どおり回答しました。',
  },
  pt: {
    Low: 'Baixo',
    Medium: 'Médio',
    High: 'Alto',
    Max: 'Máximo',
    Ultra: 'Ultra',
    xHigh: 'Muito alto',
    'Run size': 'Tamanho da execução',
    'Model effort': 'Esforço do modelo',
    'How hard the model thinks. Higher costs more.':
      'Quanto o modelo raciocina. Mais alto custa mais.',
    Instant: 'Instantâneo',
    'run size': 'tamanho da execução',
    'model effort': 'esforço do modelo',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'Quanto o próprio modelo raciocina antes de responder. Instantâneo até você escolher, e nada é enviado antes disso. Níveis mais altos custam mais tokens. Nunca muda o tamanho da execução. Só vale quando seu servidor ClawAI tem a opção ligada.',
    'The selected model has no {0} effort, so it used {1}.':
      'O modelo escolhido não tem o nível de esforço {0}, por isso usou {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'O modelo escolhido não tem o nível de esforço {0}, por isso respondeu como de costume.',
  },
  ru: {
    Low: 'Низкое',
    Medium: 'Среднее',
    High: 'Высокое',
    Max: 'Максимум',
    Ultra: 'Ультра',
    xHigh: 'Очень высокое',
    'Run size': 'Объём запуска',
    'Model effort': 'Усилие модели',
    'How hard the model thinks. Higher costs more.':
      'Насколько усердно думает модель. Выше — дороже.',
    Instant: 'Мгновенно',
    'run size': 'объём запуска',
    'model effort': 'усилие модели',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'Насколько усердно сама модель думает перед ответом. Мгновенно, пока вы не выбрали, и до этого ничего не отправляется. Высокие уровни расходуют больше токенов. Объём запуска не меняется. Действует, только если на вашем сервере ClawAI этот выбор включён.',
    'The selected model has no {0} effort, so it used {1}.':
      'У выбранной модели нет уровня усилия {0}, поэтому использован {1}.',
    'The selected model has no {0} effort, so it answered as usual.':
      'У выбранной модели нет уровня усилия {0}, поэтому она ответила как обычно.',
  },
  th: {
    Low: 'ต่ำ',
    Medium: 'ปานกลาง',
    High: 'สูง',
    Max: 'สูงสุด',
    Ultra: 'อัลตรา',
    xHigh: 'สูงมาก',
    'Run size': 'ขนาดการรัน',
    'Model effort': 'ระดับการคิดของโมเดล',
    'How hard the model thinks. Higher costs more.': 'โมเดลคิดมากแค่ไหน ยิ่งสูงยิ่งมีค่าใช้จ่าย',
    Instant: 'ทันที',
    'run size': 'ขนาดการรัน',
    'model effort': 'ระดับการคิดของโมเดล',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      'โมเดลคิดมากแค่ไหนก่อนตอบ เป็นแบบทันทีจนกว่าคุณจะเลือก และจะไม่ส่งอะไรก่อนนั้น ระดับที่สูงกว่าใช้โทเค็นมากกว่า ไม่เปลี่ยนขนาดการรัน มีผลเมื่อเซิร์ฟเวอร์ ClawAI ของคุณเปิดตัวเลือกนี้เท่านั้น',
    'The selected model has no {0} effort, so it used {1}.':
      'โมเดลที่เลือกไม่มีระดับการคิด {0} จึงใช้ {1}',
    'The selected model has no {0} effort, so it answered as usual.':
      'โมเดลที่เลือกไม่มีระดับการคิด {0} จึงตอบตามปกติ',
  },
  zh: {
    Low: '低',
    Medium: '中',
    High: '高',
    Max: '最大',
    Ultra: '超高',
    xHigh: '很高',
    'Run size': '运行规模',
    'Model effort': '模型思考强度',
    'How hard the model thinks. Higher costs more.': '模型思考的深度。越高费用越多。',
    Instant: '即时',
    'run size': '运行规模',
    'model effort': '模型思考强度',
    'How hard the model itself thinks before answering. Instant until you pick, and nothing is sent until you do. Higher levels cost more tokens. It never changes the run size. It takes effect only when your ClawAI server has the effort choice turned on.':
      '模型在回答前思考的深度。选择之前为即时，且不会发送任何内容。级别越高消耗的 token 越多。不会改变运行规模。仅当你的 ClawAI 服务器开启了该选项时生效。',
    'The selected model has no {0} effort, so it used {1}.':
      '所选模型没有 {0} 思考强度，因此使用了 {1}。',
    'The selected model has no {0} effort, so it answered as usual.':
      '所选模型没有 {0} 思考强度，因此按常规方式回答。',
  },
};
