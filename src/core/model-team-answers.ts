import { z } from 'zod';

import { FINDING_SEVERITIES } from './findings';
import { scrubTeamText } from './model-team-brief';
import { MODEL_TEAM_ANSWER_CHARS, MODEL_TEAM_FINDINGS_PER_ANSWER } from './model-team.constants';
import { normalizeWorkspacePath } from './workspace-path-policy';

import type { HelperAnswer, HelperFinding, PrimaryDecision } from './model-team.types';

/** One line, secrets masked: a model may quote what it was not meant to have. */
const line = (maximum: number) =>
  z
    .string()
    .max(20_000)
    .transform((value) => scrubTeamText(value).replaceAll(/\s+/gu, ' ').trim().slice(0, maximum));
const requiredLine = (maximum: number) => line(maximum).pipe(z.string().min(1));

const helperFindingSchema = z.object({
  title: requiredLine(200),
  severity: z.enum(FINDING_SEVERITIES),
  confidence: z.enum(['high', 'medium', 'low']),
  path: z.string().min(1).max(4_096).transform(normalizeWorkspacePath),
  line: z.number().int().min(1).max(1_000_000).nullish(),
  evidence: requiredLine(1_000),
  impact: requiredLine(600),
  fix: requiredLine(1_000),
  testIdea: line(600).nullish(),
});

const helperEnvelopeSchema = z.object({ findings: z.array(z.unknown()).max(200) });
const decisionEnvelopeSchema = z.object({ decisions: z.array(z.unknown()).max(200) });
const decisionSchema = z.object({
  id: z.string().max(20),
  decision: z.enum(['accept', 'reject', 'defer']),
  reason: requiredLine(400),
});

const DECISIONS = { accept: 'accepted', reject: 'rejected', defer: 'deferred' } as const;

/** The JSON object in an answer, with or without a code fence or a sentence around it. */
function jsonObject(answer: string): unknown {
  const from = answer.indexOf('{');
  const to = answer.lastIndexOf('}');
  if (answer.length > MODEL_TEAM_ANSWER_CHARS || from < 0 || to < from) return undefined;
  try {
    return JSON.parse(answer.slice(from, to + 1));
  } catch {
    return undefined;
  }
}

function toFinding(
  candidate: unknown,
  changedPaths: ReadonlySet<string>,
): HelperFinding | undefined {
  const parsed = helperFindingSchema.safeParse(candidate);
  if (!parsed.success || !changedPaths.has(parsed.data.path)) return undefined;
  const { line: at, testIdea, ...finding } = parsed.data;
  return {
    ...finding,
    ...(typeof at === 'number' ? { line: at } : {}),
    ...(typeof testIdea === 'string' && testIdea.length > 0 ? { testIdea } : {}),
  };
}

/** Nothing when the answer is not in the agreed shape at all. */
export function parseHelperAnswer(
  answer: string,
  changedPaths: readonly string[],
): HelperAnswer | undefined {
  const envelope = helperEnvelopeSchema.safeParse(jsonObject(answer));
  if (!envelope.success) return undefined;
  const inScope = new Set(changedPaths);
  const candidates = envelope.data.findings;
  const findings = candidates
    .flatMap((candidate) => {
      const finding = toFinding(candidate, inScope);
      return finding === undefined ? [] : [finding];
    })
    .slice(0, MODEL_TEAM_FINDINGS_PER_ANSWER);
  return { findings, rejected: candidates.length - findings.length };
}

/** The primary's decision per finding id. A decision with no reason is not one. */
export function parsePrimaryDecisions(answer: string): ReadonlyMap<string, PrimaryDecision> {
  const decisions = new Map<string, PrimaryDecision>();
  const envelope = decisionEnvelopeSchema.safeParse(jsonObject(answer));
  for (const candidate of envelope.success ? envelope.data.decisions : []) {
    const parsed = decisionSchema.safeParse(candidate);
    if (!parsed.success || decisions.has(parsed.data.id)) continue;
    decisions.set(parsed.data.id, {
      decision: DECISIONS[parsed.data.decision],
      reason: parsed.data.reason,
    });
  }
  return decisions;
}

/** Where and what, so the same defect raised twice is shown and judged once. */
export function helperFindingIdentity(finding: HelperFinding): string {
  return `${finding.path}:${String(finding.line ?? 0)}:${finding.title.toLowerCase()}`;
}
