// A retired model's pick moves to its replacement.
const MESSAGE = 'Your model {0} was retired by its provider. You are now on {1}.';

export const retiredModelTranslations = Object.fromEntries(
  Object.entries({
    ar: 'أوقف المزوّد نموذجك {0}. أنت الآن على {1}.',
    de: 'Ihr Modell {0} wurde vom Anbieter eingestellt. Sie verwenden jetzt {1}.',
    es: 'El proveedor retiró tu modelo {0}. Ahora usas {1}.',
    fa: 'ارائه‌دهنده مدل {0} شما را بازنشسته کرد. اکنون از {1} استفاده می‌کنید.',
    fr: 'Votre modèle {0} a été retiré par son fournisseur. Vous utilisez maintenant {1}.',
    hi: 'आपका मॉडल {0} उसके प्रदाता ने बंद कर दिया है। अब आप {1} पर हैं।',
    it: 'Il tuo modello {0} è stato ritirato dal fornitore. Ora usi {1}.',
    ja: 'モデル {0} はプロバイダーによって提供終了になりました。現在は {1} を使用しています。',
    pt: 'Seu modelo {0} foi descontinuado pelo provedor. Agora você usa {1}.',
    ru: 'Провайдер прекратил поддержку модели {0}. Теперь используется {1}.',
    th: 'ผู้ให้บริการยุติโมเดล {0} แล้ว ตอนนี้คุณใช้ {1}',
    zh: '提供商已停用您的模型 {0}。您现在使用的是 {1}。',
  }).map(([locale, translated]) => [locale, { [MESSAGE]: translated }]),
);
