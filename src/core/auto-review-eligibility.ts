import { z } from 'zod';

import { isReviewableCommand } from './auto-review-command';
import { isReviewableReadPath, isReviewableWritePath } from './auto-review-paths';
import {
  AUTO_REVIEW_EFFECTS,
  AUTO_REVIEW_FILE_STEPS,
  AUTO_REVIEW_MODES,
  AUTO_REVIEW_OPERATIONS,
  AUTO_REVIEW_POLICY_CODES,
} from './auto-review.constants';
import { protectedCallTargets } from './protected-paths-call';
import { redactText, redactValue } from './redaction';
import { advertisedWorkspaceRootIndex } from './workspace-scope';

import type { AutoReviewAskCause, AutoReviewCandidate } from './auto-review.types';

const COMMAND_TOOL = 'workspace.command';
const WORKSPACE_FOLDER_KEY = /^[a-f0-9]{20}$/u;
const ENCODED_FIELD = /"[A-Za-z]*Base64":/u;

const targetArgumentsSchema = z
  .object({
    rootKey: z.string().optional(),
    cwdRootKey: z.string().optional(),
    kind: z.string().optional(),
    transaction: z
      .object({
        operations: z.array(z.object({ kind: z.string(), rootKey: z.string() }).loose()).min(1),
      })
      .loose()
      .optional(),
  })
  .loose();

/** An external output folder the user granted has a key of its own, and is outside the workspace. */
function isWorkspaceRoot(rootKey: string): boolean {
  return advertisedWorkspaceRootIndex(rootKey) !== undefined || WORKSPACE_FOLDER_KEY.test(rootKey);
}

function staysInWorkspaceRoots(input: z.infer<typeof targetArgumentsSchema>): boolean {
  const steps = input.transaction?.operations ?? [];
  const kinds = [input.kind, ...steps.map((step) => step.kind)];
  const roots = [input.rootKey, input.cwdRootKey, ...steps.map((step) => step.rootKey)];
  return (
    kinds.every((kind) => kind === undefined || AUTO_REVIEW_FILE_STEPS.has(kind)) &&
    roots.every((root) => root === undefined || isWorkspaceRoot(root))
  );
}

function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) {
    const texts = value.flatMap((entry: unknown) => textsOf(entry));
    // Lines of one file arrive as a list: a key split over two of them is still a key.
    return [...texts, texts.join('\n')];
  }
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value).flatMap((entry: unknown) => textsOf(entry));
}

/** Encoded content can be neither read by the reviewer nor searched for secrets. */
function hidesOrHoldsSecret(args: Readonly<Record<string, unknown>>): boolean {
  const plain = JSON.stringify(args);
  return (
    ENCODED_FIELD.test(plain) ||
    JSON.stringify(redactValue(args)) !== plain ||
    textsOf(args).some((text) => redactText(text) !== text)
  );
}

function isOrdinaryQuestion(candidate: AutoReviewCandidate): boolean {
  const { request } = candidate;
  return (
    AUTO_REVIEW_POLICY_CODES.has(candidate.code) &&
    !candidate.personRequired &&
    AUTO_REVIEW_MODES.has(request.mode) &&
    request.workspaceTrusted &&
    request.risk !== 'R4' &&
    AUTO_REVIEW_EFFECTS.has(request.effect)
  );
}

function isReviewableKind(candidate: AutoReviewCandidate): boolean {
  return (
    Object.hasOwn(AUTO_REVIEW_OPERATIONS, candidate.toolName) &&
    AUTO_REVIEW_OPERATIONS[candidate.toolName]?.includes(candidate.operation) === true
  );
}

function isReviewableTarget(candidate: AutoReviewCandidate): boolean {
  const { effect, subject } = candidate.request;
  const parsed = targetArgumentsSchema.safeParse(candidate.arguments);
  if (subject === undefined || !parsed.success) return false;
  if (subject.domains.length > 0 || !staysInWorkspaceRoots(parsed.data)) return false;
  // The same list that makes every mode ask; a plain read of such a file is not a write to it.
  if (effect !== 'read' && protectedCallTargets(candidate).length > 0) return false;
  if (effect !== 'workspace-write') return subject.paths.every(isReviewableReadPath);
  return subject.paths.length > 0 && subject.paths.every(isReviewableWritePath);
}

/**
 * Why this call must go to the person, or undefined when a reviewer may see it.
 *
 * Decided here, in code, before any model is asked: a model can be talked into
 * an answer, so nothing that must always reach a person depends on one.
 */
export function autoReviewRefusal(candidate: AutoReviewCandidate): AutoReviewAskCause | undefined {
  if (!isOrdinaryQuestion(candidate)) return 'policy';
  if (!isReviewableKind(candidate)) return 'kind';
  if (!isReviewableTarget(candidate)) return 'path';
  if (hidesOrHoldsSecret(candidate.arguments)) return 'secret';
  if (
    candidate.toolName === COMMAND_TOOL &&
    !isReviewableCommand(candidate.arguments, candidate.request.scope.targetId)
  ) {
    return 'command';
  }
  return undefined;
}
