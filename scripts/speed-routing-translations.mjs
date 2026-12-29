// The composer's Speed choices.
const words = {
  ar: ['قياسي', 'سريع', 'متعمق'],
  de: ['Standard', 'Schnell', 'Gründlich'],
  es: ['Estándar', 'Rápido', 'Minucioso'],
  fa: ['استاندارد', 'سریع', 'دقیق'],
  fr: ['Standard', 'Rapide', 'Approfondi'],
  hi: ['मानक', 'तेज़', 'गहन'],
  it: ['Standard', 'Veloce', 'Approfondito'],
  ja: ['標準', '高速', '徹底'],
  pt: ['Padrão', 'Rápido', 'Minucioso'],
  ru: ['Стандартно', 'Быстро', 'Тщательно'],
  th: ['มาตรฐาน', 'เร็ว', 'ละเอียด'],
  zh: ['标准', '快速', '深入'],
};

export const speedRoutingTranslations = Object.fromEntries(
  Object.entries(words).map(([locale, [standard, fast, thorough]]) => [
    locale,
    { Standard: standard, Fast: fast, Thorough: thorough },
  ]),
);
