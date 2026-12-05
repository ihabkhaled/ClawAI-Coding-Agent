import type { AnswerSegment, ParsedAnswerRichContent } from '../core/answer-rich-blocks.types';
import type { AnswerRichRenderLabels } from './answer-rich-render.types';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Renders an answer's parsed rich blocks ({@link parseAnswerRichBlocks}) to escaped, static HTML:
 * every character of every segment is escaped, so nothing a diagram or formula's source contains can
 * become a tag, an attribute, a script, or a link. No inline `style`, no `<script>`, no `href`.
 *
 * Mermaid and KaTeX are not bundled yet (see the backlog item's `wiringNeeded`), so a rich block's
 * visible canvas shows a translated pending label; its raw source stays reachable at any time through
 * the native `<details>`/`<summary>` "Show source" toggle, which needs no script to open.
 */
export function renderAnswerRichSegments(
  parsed: ParsedAnswerRichContent,
  labels: AnswerRichRenderLabels,
): string {
  return parsed.segments.map((segment) => renderSegment(segment, labels)).join('');
}

function renderSegment(segment: AnswerSegment, labels: AnswerRichRenderLabels): string {
  if (segment.kind === 'text') {
    return escapeHtml(segment.text).replaceAll('\n', '<br>');
  }

  const pendingLabel = segment.kind === 'mermaid' ? labels.mermaidPending : labels.mathPending;
  return [
    `<div class="rich-block" data-rich-block-kind="${escapeHtml(segment.kind)}">`,
    `<div class="rich-block-canvas" data-rich-block-pending="true">${escapeHtml(pendingLabel)}</div>`,
    '<details class="rich-block-source">',
    `<summary>${escapeHtml(labels.showSource)}</summary>`,
    `<pre><code>${escapeHtml(segment.source)}</code></pre>`,
    '</details>',
    '</div>',
  ].join('');
}
