import { parseAnswerRichBlocks } from '../answer-rich-blocks';

const FLOWCHART_START = /^\s*(?:%%[^\n]*\n\s*)*(?:graph|flowchart)\b/u;

/** The Mermaid diagrams in a text: a whole Mermaid file, or each fenced block of a Markdown one. */
export function mermaidSources(text: string, isMermaidFile = false): readonly string[] {
  if (text.trim() === '') return [];
  if (isMermaidFile) return [text];
  const fenced = parseAnswerRichBlocks(text).segments.flatMap((segment) =>
    segment.kind === 'mermaid' ? [segment.source] : [],
  );
  if (fenced.length > 0) return fenced;
  return FLOWCHART_START.test(text) ? [text] : [];
}
