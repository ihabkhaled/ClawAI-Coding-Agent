// The inline "summarize and continue" card shown in the transcript when a
// conversation is nearly full. "Summarize and continue" already exists.
const title = 'Context nearly full';
const text =
  'This conversation has used {0}% of the model’s room. Summarize it and continue in a new one? The original stays in your history.';
const decline = 'Not now';
// The context chip's tooltip: what the window holds is not what was sent.
const sent = '{0} tokens sent in total, because every step sends the conversation again';

export const compactionOfferTranslations = {
  ar: {
    [title]: 'السياق شبه ممتلئ',
    [text]:
      'استخدمت هذه المحادثة {0}% من سعة النموذج. هل تريد تلخيصها والمتابعة في محادثة جديدة؟ تبقى المحادثة الأصلية في سجلك.',
    [decline]: 'ليس الآن',
    [sent]: 'أُرسل {0} رمزًا في المجموع، لأن كل خطوة ترسل المحادثة من جديد',
  },
  de: {
    [title]: 'Kontext fast voll',
    [text]:
      'Diese Unterhaltung hat {0} % des Platzes des Modells belegt. Zusammenfassen und in einer neuen fortsetzen? Das Original bleibt in Ihrem Verlauf.',
    [decline]: 'Nicht jetzt',
    [sent]: 'Insgesamt {0} Tokens gesendet, weil jeder Schritt die Unterhaltung erneut sendet',
  },
  es: {
    [title]: 'Contexto casi lleno',
    [text]:
      'Esta conversación ha usado el {0} % del espacio del modelo. ¿Resumirla y continuar en una nueva? La original se conserva en tu historial.',
    [decline]: 'Ahora no',
    [sent]: '{0} tokens enviados en total, porque cada paso vuelve a enviar la conversación',
  },
  fa: {
    [title]: 'زمینه تقریباً پر است',
    [text]:
      'این گفتگو {0}٪ از ظرفیت مدل را استفاده کرده است. خلاصه شود و در گفتگوی جدید ادامه پیدا کند؟ گفتگوی اصلی در تاریخچهٔ شما می‌ماند.',
    [decline]: 'حالا نه',
    [sent]: 'در مجموع {0} توکن فرستاده شد، چون هر گام گفتگو را دوباره می‌فرستد',
  },
  fr: {
    [title]: 'Contexte presque plein',
    [text]:
      'Cette conversation a utilisé {0} % de la place du modèle. La résumer et continuer dans une nouvelle ? L’originale reste dans votre historique.',
    [decline]: 'Pas maintenant',
    [sent]: '{0} jetons envoyés au total, car chaque étape renvoie la conversation',
  },
  hi: {
    [title]: 'संदर्भ लगभग भर गया है',
    [text]:
      'इस बातचीत ने मॉडल की जगह का {0}% उपयोग कर लिया है। इसका सारांश बनाकर नई बातचीत में जारी रखें? मूल बातचीत आपके इतिहास में बनी रहती है।',
    [decline]: 'अभी नहीं',
    [sent]: 'कुल {0} टोकन भेजे गए, क्योंकि हर चरण बातचीत को फिर से भेजता है',
  },
  it: {
    [title]: 'Contesto quasi pieno',
    [text]:
      'Questa conversazione ha usato il {0}% dello spazio del modello. Riassumerla e continuare in una nuova? L’originale resta nella cronologia.',
    [decline]: 'Non ora',
    [sent]: '{0} token inviati in totale, perché ogni passo invia di nuovo la conversazione',
  },
  ja: {
    [title]: 'コンテキストがほぼ満杯です',
    [text]:
      'この会話はモデルの容量の {0}% を使用しました。要約して新しい会話で続けますか？元の会話は履歴に残ります。',
    [decline]: '今はしない',
    [sent]: '合計 {0} トークンを送信しました。各ステップで会話を送り直すためです',
  },
  pt: {
    [title]: 'Contexto quase cheio',
    [text]:
      'Esta conversa usou {0}% do espaço do modelo. Resumir e continuar numa nova? A original continua no seu histórico.',
    [decline]: 'Agora não',
    [sent]: '{0} tokens enviados no total, porque cada etapa envia a conversa de novo',
  },
  ru: {
    [title]: 'Контекст почти заполнен',
    [text]:
      'Этот разговор занял {0}% места в окне модели. Подвести итог и продолжить в новом? Исходный разговор останется в истории.',
    [decline]: 'Не сейчас',
    [sent]: 'Всего отправлено токенов: {0}, потому что каждый шаг заново отправляет разговор',
  },
  th: {
    [title]: 'บริบทใกล้เต็มแล้ว',
    [text]:
      'การสนทนานี้ใช้พื้นที่ของโมเดลไปแล้ว {0}% สรุปและดำเนินการต่อในการสนทนาใหม่หรือไม่ การสนทนาเดิมจะยังอยู่ในประวัติของคุณ',
    [decline]: 'ไว้ก่อน',
    [sent]: 'ส่งไปทั้งหมด {0} โทเค็น เพราะทุกขั้นตอนส่งการสนทนาใหม่อีกครั้ง',
  },
  zh: {
    [title]: '上下文即将用满',
    [text]: '此对话已使用模型 {0}% 的空间。要总结并在新对话中继续吗？原对话会保留在历史记录中。',
    [decline]: '暂不',
    [sent]: '共发送 {0} 个 token，因为每一步都会重新发送对话',
  },
};
