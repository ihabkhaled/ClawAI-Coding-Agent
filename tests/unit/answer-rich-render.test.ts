import { describe, expect, it } from 'vitest';

import { parseAnswerRichBlocks } from '../../src/core/answer-rich-blocks';
import { renderAnswerRichSegments } from '../../src/webview/answer-rich-render';

import type { AnswerRichRenderLabels } from '../../src/webview/answer-rich-render.types';

const labels: AnswerRichRenderLabels = {
  mathPending: 'Math renders once ClawAI bundles a math engine.',
  mermaidPending: 'Diagrams render once ClawAI bundles Mermaid.',
  showSource: 'Show source',
};

describe('renderAnswerRichSegments', () => {
  it('renders a mermaid block with a pending canvas and an always-available source toggle', () => {
    const parsed = parseAnswerRichBlocks('```mermaid\ngraph TD;\nA-->B;\n```');

    const html = renderAnswerRichSegments(parsed, labels);

    expect(html).toContain('data-rich-block-kind="mermaid"');
    expect(html).toContain('Diagrams render once ClawAI bundles Mermaid.');
    expect(html).toContain('<summary>Show source</summary>');
    expect(html).toContain('<pre><code>graph TD;\nA--&gt;B;</code></pre>');
  });

  it('renders a math block with its own pending label', () => {
    const parsed = parseAnswerRichBlocks('$$x^2$$');

    const html = renderAnswerRichSegments(parsed, labels);

    expect(html).toContain('data-rich-block-kind="math-block"');
    expect(html).toContain('Math renders once ClawAI bundles a math engine.');
    expect(html).toContain('<pre><code>x^2</code></pre>');
  });

  it('escapes plain text segments and turns newlines into line breaks', () => {
    const parsed = parseAnswerRichBlocks('Line one\nLine two <b>bold</b>');

    const html = renderAnswerRichSegments(parsed, labels);

    expect(html).toContain('Line one<br>Line two &lt;b&gt;bold&lt;/b&gt;');
    expect(html).not.toContain('<b>bold</b>');
  });

  it('never emits a script tag, inline style, or live link from untrusted diagram text', () => {
    const malicious = '```mermaid\n<script>alert(1)</script> [click](http://evil.example)\n```';
    const parsed = parseAnswerRichBlocks(malicious);

    const html = renderAnswerRichSegments(parsed, labels);

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('style=');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('<a ');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders an answer with no rich blocks as escaped plain text only', () => {
    const parsed = parseAnswerRichBlocks('Just an answer, no diagrams or math.');

    const html = renderAnswerRichSegments(parsed, labels);

    expect(html).toBe('Just an answer, no diagrams or math.');
  });
});
