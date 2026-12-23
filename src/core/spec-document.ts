import { neutralizeHiddenCharacters } from './external-text';
import { planLines, planTextRevision } from './plan-comment';
import {
  SPEC_FILE_MAX_CHARACTERS,
  SPEC_NAME_FALLBACK,
  SPEC_NAME_MAX_CHARACTERS,
  SPEC_STEPS,
  SPECS_DIRECTORY,
} from './spec-document.constants';
import { isSafeRelativeWorkspacePath } from './workspace-path-policy';

import type {
  SpecAnswerResult,
  SpecApprovalResult,
  SpecRecord,
  SpecStep,
  SpecStepState,
  SpecStepStates,
  SpecTexts,
} from './spec-document.types';

const SPEC_NAME = /^[a-z0-9][a-z0-9-]*$/u;
const OPENING_FENCE = /^```(?:markdown|md)?$/iu;

export function specPath(name: string, step: SpecStep): string {
  return `${SPECS_DIRECTORY}/${name}/${step}.md`;
}

/** Folder names come from the repository, so only the shape this feature writes is listed. */
export function isSpecName(name: string): boolean {
  return (
    name.length <= SPEC_NAME_MAX_CHARACTERS &&
    SPEC_NAME.test(name) &&
    isSafeRelativeWorkspacePath(specPath(name, 'tasks'))
  );
}

function shortSlug(title: string): string {
  const words = title
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter((word) => word.length > 0);
  let slug = '';
  for (const word of words) {
    const longer = slug === '' ? word : `${slug}-${word}`;
    // Room is left for the number that tells two equal names apart.
    if (longer.length > SPEC_NAME_MAX_CHARACTERS - 4) break;
    slug = longer;
  }
  return slug;
}

/**
 * A folder name for a spec, from the first words of the idea.
 *
 * A title without Latin letters, or one the path rules read as a credential
 * file ("api key rotation"), gets the plain fallback instead of a refusal.
 */
export function specNameFor(title: string, taken: ReadonlySet<string>): string {
  const slug = shortSlug(title);
  const base = isSpecName(slug) ? slug : SPEC_NAME_FALLBACK;
  let name = base;
  for (let suffix = 2; taken.has(name); suffix += 1) name = `${base}-${String(suffix)}`;
  return name;
}

/** Line endings and a byte-order mark differ between checkouts; an approval must not. */
export function normalizeSpecText(raw: string): string | undefined {
  const text = planLines(raw.startsWith('\uFEFF') ? raw.slice(1) : raw)
    .join('\n')
    .trim();
  return text.length === 0 ? undefined : text;
}

function unfenced(lines: readonly string[]): readonly string[] {
  const heading = lines.findIndex((line) => line.startsWith('# '));
  const fence = lines.findIndex((line) => OPENING_FENCE.test(line.trim()));
  if (fence < 0 || heading < 0 || fence > heading) return lines;
  const close = lines.map((line) => line.trim()).lastIndexOf('```');
  return close > heading ? lines.slice(fence + 1, close) : lines.slice(fence + 1);
}

/**
 * The file inside a model's answer: from its first title to the end.
 *
 * An answer with no title is a remark or a question, not a file, and is
 * refused. Invisible characters become visible markers, so the text the user
 * reads and approves is all the text there is.
 */
export function specAnswerText(answer: string): SpecAnswerResult {
  const lines = unfenced(planLines(neutralizeHiddenCharacters(answer).text));
  const heading = lines.findIndex((line) => line.startsWith('# '));
  if (heading < 0) return { ok: false, refusal: 'no-document' };
  const text = lines.slice(heading).join('\n').trim();
  return text.length > SPEC_FILE_MAX_CHARACTERS
    ? { ok: false, refusal: 'too-long' }
    : { ok: true, text };
}

/** One revision for everything a step builds on; undefined for the first step. */
export function specBasis(texts: SpecTexts, step: SpecStep): string | undefined {
  const earlier = SPEC_STEPS.slice(0, SPEC_STEPS.indexOf(step));
  if (earlier.length === 0) return undefined;
  return planTextRevision(
    earlier
      .map((name) => {
        const text = texts[name];
        return text === undefined ? 'missing' : planTextRevision(text);
      })
      .join('\n'),
  );
}

function stepState(
  texts: SpecTexts,
  record: SpecRecord,
  step: SpecStep,
  earlierApproved: boolean,
): SpecStepState {
  const text = texts[step];
  if (text === undefined) return 'missing';
  const known = record[step];
  const basis = specBasis(texts, step);
  if (known?.basedOn !== undefined && known.basedOn !== basis) return 'outdated';
  const approved =
    earlierApproved && known?.approved === planTextRevision(text) && known.basedOn === basis;
  return approved ? 'approved' : 'draft';
}

/**
 * Where each file stands, worked out from its present text every time.
 *
 * Nothing is stored as "approved": the user's state holds the hash they
 * approved, so any later edit, by anyone, ends the approval by itself, and a
 * spec that arrives with a cloned repository starts as a draft.
 */
export function specStepStates(texts: SpecTexts, record: SpecRecord): SpecStepStates {
  const requirements = stepState(texts, record, 'requirements', true);
  const design = stepState(texts, record, 'design', requirements === 'approved');
  const tasks = stepState(texts, record, 'tasks', design === 'approved');
  return { requirements, design, tasks };
}

/** The first file that is not approved; undefined when the tasks may run. */
export function nextSpecStep(states: SpecStepStates): SpecStep | undefined {
  return SPEC_STEPS.find((step) => states[step] !== 'approved');
}

/** Approves exactly `revision`: refused when the file is no longer the one that was read. */
export function approveSpecStep(
  texts: SpecTexts,
  record: SpecRecord,
  step: SpecStep,
  revision: string,
): SpecApprovalResult {
  const text = texts[step];
  if (text === undefined) return { ok: false, refusal: 'missing' };
  if (planTextRevision(text) !== revision) return { ok: false, refusal: 'stale' };
  const next = nextSpecStep(specStepStates(texts, record));
  if (next !== undefined && SPEC_STEPS.indexOf(next) < SPEC_STEPS.indexOf(step)) {
    return { ok: false, refusal: 'earlier-step' };
  }
  if (neutralizeHiddenCharacters(text).removed > 0) {
    return { ok: false, refusal: 'hidden-characters' };
  }
  return {
    ok: true,
    record: { ...record, [step]: { approved: revision, basedOn: specBasis(texts, step) } },
  };
}
