import { describe, expect, it } from 'vitest';

import { hasRtlLetter, resolveTextDirection } from '../../src/core/text-direction';

// The same sentences as the web app's
// apps/claw-frontend/src/utilities/__tests__/text-direction.utility.test.ts (the owner's phone
// screenshots, 2026-11-29). Change both together.
describe('resolveTextDirection', () => {
  it.each([
    'ببساطة:',
    'يوم السبت 5 ديسمبر 2026، حدث ختامي اسمه Out of Time.',
    'الساعة 2 مساءً بتوقيت شرق أمريكا = 9 مساءً بتوقيت القاهرة.',
    'الأبواب تفتح قبلها 40 دقيقة، أي 8:20 مساءً بتوقيت القاهرة.',
    'فيه كشف عن Captain X، عرض موسيقي، ومكافأة سكن ذهبي لكل الحاضرين.',
    '(القاهرة = UTC+2 شتاءً، والحدث 7 مساءً UTC، فالنتيجة 9 مساءً.)',
    'Epic رسمياً ويعلن بداية 2017، حقبة بـ"نهاية" تصفه: `"The epic conclusion of all Fortnite Chapters begins December 5"`',
    'الكشف عن هوية Captain X الحقيقية وراء قناع Mega Chest',
    'مكافآت الحضور: Solid Gold Captain Outfit (من عدة خيارات عشوائية) + شاشة تحميل Out of Time',
    "تسجيل الدخول بين 9 صباحاً و3 عصراً يوم 5 ديسمبر = مكافآت ذهبية (Golden Umbrella، Gold Streak Wrap، Hope's Rucksack)",
    'اختبار ضغط للسيرفرات في 25 نوفمبر 2 مساءً، بمكافأة 80,000 XP في اليوم التالي',
    'و هل دا معناه انهظ',
  ])('reads right to left: %s', (sentence) => {
    expect(resolveTextDirection(sentence)).toBe('rtl');
  });

  it('is RTL when a Latin brand opens a mostly Arabic sentence', () => {
    expect(resolveTextDirection('Epic رسمياً ويعلن نهاية الحقبة')).toBe('rtl');
  });

  it('does not let inline code or URLs vote', () => {
    const quote = '`The epic conclusion of all Fortnite Chapters begins December 5`';
    expect(resolveTextDirection(`Epic تعلن ${quote}`)).toBe('rtl');
    expect(resolveTextDirection('https://www.fortnite.com/news/out-of-time هنا')).toBe('rtl');
    expect(resolveTextDirection(quote)).toBeUndefined();
  });

  it('keeps an English sentence with one Arabic word left to right', () => {
    expect(
      resolveTextDirection('Epic Games has officially teased the end of an era, or نهاية.'),
    ).toBe('ltr');
  });

  it('is RTL when the first strong letter is RTL, however much English follows', () => {
    expect(resolveTextDirection('مع Solid Gold Captain Outfit and Golden Umbrella')).toBe('rtl');
  });

  it('applies the 30% share when the first letter is Latin', () => {
    // 7 Latin + 3 Arabic letters = exactly 30%.
    expect(resolveTextDirection('abcdefg ابت')).toBe('rtl');
    expect(resolveTextDirection('abcdefgh ابت')).toBe('ltr');
  });

  it('returns undefined for text with no letters, including Arabic digits and punctuation', () => {
    for (const text of ['', '2026', '1:20 - 2:00 (80,000)', '٢٠٢٦ ، ؟', '[1][2].']) {
      expect(resolveTextDirection(text), text).toBeUndefined();
    }
  });

  it.each([
    ['Hebrew', 'שלום עולם, זה Fortnite'],
    ['Persian', 'این یک رویداد پایانی به نام Out of Time است'],
    ['Urdu', 'یہ آخری تقریب ہے جس کا نام Out of Time ہے'],
    ['presentation forms', '\uFEB3\uFEE0\uFE8E\uFEE1'],
    ['Hebrew presentation forms', '\uFB2A\uFB4F'],
  ])('supports %s', (_name, text) => {
    expect(resolveTextDirection(text)).toBe('rtl');
  });

  it('treats other scripts as left to right', () => {
    for (const text of ['Hello', 'Привет', '你好', 'สวัสดี', 'नमस्ते']) {
      expect(resolveTextDirection(text), text).toBe('ltr');
    }
    expect(hasRtlLetter('abc 123')).toBe(false);
    expect(hasRtlLetter('abc ا')).toBe(true);
  });
});
