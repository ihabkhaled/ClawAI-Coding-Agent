import { describe, expect, it } from 'vitest';

import { parseAnswerRichBlocks } from '../../src/core/answer-rich-blocks';
import { ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH } from '../../src/core/answer-rich-blocks.constants';

describe('parseAnswerRichBlocks', () => {
  it('extracts a fenced mermaid block from surrounding text', () => {
    const markdown = 'Before.\n```mermaid\ngraph TD;\nA-->B;\n```\nAfter.';

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(1);
    expect(parsed.segments).toEqual([
      { kind: 'text', text: 'Before.\n' },
      { kind: 'mermaid', source: 'graph TD;\nA-->B;' },
      { kind: 'text', text: '\nAfter.' },
    ]);
  });

  it('extracts a block math expression delimited by $$', () => {
    const markdown = 'The answer is $$ x = \\frac{-b}{2a} $$ for this case.';

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(1);
    expect(parsed.segments).toEqual([
      { kind: 'text', text: 'The answer is ' },
      { kind: 'math-block', source: ' x = \\frac{-b}{2a} ' },
      { kind: 'text', text: ' for this case.' },
    ]);
  });

  it('extracts multiple rich blocks of different kinds in document order', () => {
    const markdown = '$$a+b$$\n```mermaid\ngraph LR;\nX-->Y;\n```';

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(2);
    expect(parsed.segments).toEqual([
      { kind: 'math-block', source: 'a+b' },
      { kind: 'text', text: '\n' },
      { kind: 'mermaid', source: 'graph LR;\nX-->Y;' },
    ]);
  });

  it('returns a single text segment when there are no rich blocks', () => {
    const markdown = 'Plain answer text with a $5 price, not math.';

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(0);
    expect(parsed.segments).toEqual([{ kind: 'text', text: markdown }]);
  });

  it('leaves an unterminated mermaid fence as plain text instead of hiding the rest of the answer', () => {
    const markdown = 'Start.\n```mermaid\ngraph TD;\nA-->B;\n(no closing fence)';

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(0);
    expect(parsed.segments).toEqual([{ kind: 'text', text: markdown }]);
  });

  it('leaves a rich block over the maximum source length as plain text', () => {
    const oversized = 'x'.repeat(ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH + 1);
    const markdown = `before $$${oversized}$$ after`;

    const parsed = parseAnswerRichBlocks(markdown);

    expect(parsed.richBlockCount).toBe(0);
    expect(parsed.segments).toEqual([{ kind: 'text', text: markdown }]);
  });

  it('never drops or reorders any character of the original answer', () => {
    const markdown = 'A $$1+1$$ B\n```mermaid\ngraph TD;\nC-->D;\n``` E';

    const parsed = parseAnswerRichBlocks(markdown);

    const rebuilt = parsed.segments
      .map((segment) =>
        segment.kind === 'text'
          ? segment.text
          : segment.kind === 'mermaid'
            ? `\`\`\`mermaid\n${segment.source}\n\`\`\``
            : `$$${segment.source}$$`,
      )
      .join('');
    expect(rebuilt).toBe(markdown);
  });
});
