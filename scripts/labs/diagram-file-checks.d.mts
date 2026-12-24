export function bracketProblem(text: string): string;
export function parseXml(text: string): {
  problem: string;
  root: string;
  names: Map<string, number>;
};
export const DIAGRAM_KINDS: string[];
export function checkDiagramText(kind: string, text: unknown): { ok: boolean; problem: string };
