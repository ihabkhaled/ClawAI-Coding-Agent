import { describe, expect, it } from 'vitest';

import { renderContextMeterMarkup } from '../../src/webview/context-meter-markup';

/** Marks every string that passed through the translator. */
const marked = (message: string): string => `[[${message}]]`;

describe('renderContextMeterMarkup', () => {
  const html = renderContextMeterMarkup(marked);

  it('is hidden until the script has a reading to show', () => {
    expect(html).toMatch(/<section id="contextMeter"[^>]* hidden>/u);
    expect(html).toMatch(/id="contextMeterCompact"[^>]* hidden>/u);
  });

  it('exposes the level as a named meter with no value before one is known', () => {
    expect(html).toMatch(/role="meter" aria-label="\[\[Context\]\]" aria-valuemin="0" hidden/u);
    expect(html).not.toContain('aria-valuenow');
    expect(html).not.toContain('aria-valuemax');
  });

  it('carries every sentence the script shows through the translator', () => {
    const values = [...html.matchAll(/ data-(?!state)[a-z-]+="([^"]*)"/gu)].map(
      (match) => match[1],
    );
    expect(values).toHaveLength(10);
    for (const value of values) expect(value).toMatch(/^\[\[.+\]\]$/u);
    expect(html).toContain('data-used="[[{0} of {1} tokens used]]"');
  });

  it('sets no inline style, which the content security policy would refuse', () => {
    expect(html).not.toContain('style=');
  });
});
