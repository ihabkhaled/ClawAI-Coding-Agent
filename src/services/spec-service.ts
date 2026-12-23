import { planTextRevision } from '../core/plan-comment';
import {
  approveSpecStep,
  nextSpecStep,
  normalizeSpecText,
  specAnswerText,
  specBasis,
  specNameFor,
  specStepStates,
} from '../core/spec-document';
import { SPEC_STEPS } from '../core/spec-document.constants';
import { buildSpecStepPrompt, buildSpecTaskPrompt } from '../core/spec-prompts';
import { parseSpecTasks, settleSpecTicks, tickSpecTask } from '../core/spec-tasks';

import type { SpecAnswerResult, SpecStep, SpecTexts } from '../core/spec-document.types';
import type { SpecSource } from '../core/spec-prompts.types';
import type { SpecTask, SpecTaskProof } from '../core/spec-tasks.types';
import type {
  SpecDraftRequest,
  SpecKey,
  SpecOutcome,
  SpecOverview,
  SpecServicePorts,
  UnreadableSpec,
} from './spec-service.types';

type Proof = Pick<SpecTaskProof, 'confirmed' | 'passed'>;
type CheckedTask = { readonly proof: Proof } | { readonly failed: SpecOutcome };

function sameTexts(left: SpecTexts, right: SpecTexts): boolean {
  return SPEC_STEPS.every((step) => left[step] === right[step]);
}

/**
 * Requirements, then design, then tasks, then the work: one step at a time,
 * and each only after the user approved the exact text of the one before.
 *
 * The files are repository content, so they decide nothing about themselves:
 * approval lives in the user's own state as a hash, and a tick is written here,
 * after a check this service ran or an answer the user gave.
 */
export class SpecService {
  /** One step at a time: two runs would judge each other's changes. */
  private busy = false;
  /** What the last failed check of a task printed, for its next attempt. */
  private readonly failures = new Map<string, string>();

  constructor(private readonly ports: SpecServicePorts) {}

  async overview(): Promise<readonly (SpecOverview | UnreadableSpec)[]> {
    const folderKey = this.ports.files.folderKey();
    if (folderKey === undefined) return [];
    const names = await this.ports.files.names(folderKey);
    return Promise.all(
      names.map(async (name) => {
        const key = { folderKey, name };
        try {
          return await this.look(key);
        } catch {
          return { key, unreadable: true as const };
        }
      }),
    );
  }

  /** Where one spec stands. Rejects when a file cannot be read. */
  async look(key: SpecKey): Promise<SpecOverview> {
    const texts = await this.ports.files.read(key);
    return {
      key,
      states: specStepStates(texts, this.ports.approvals.read(key)),
      tasks: texts.tasks === undefined ? [] : parseSpecTasks(texts.tasks),
    };
  }

  /** The revision of a file as it is now, for the approval the user is about to give. */
  async revision(key: SpecKey, step: SpecStep): Promise<string | undefined> {
    const text = (await this.ports.files.read(key))[step];
    return text === undefined ? undefined : planTextRevision(text);
  }

  create(title: string, source: SpecSource, signal: AbortSignal): Promise<SpecOutcome> {
    return this.exclusive(signal, async () => {
      const folderKey = this.ports.files.folderKey();
      if (folderKey === undefined) return { code: 'no-folder' };
      const taken = new Set(await this.ports.files.names(folderKey));
      const key = { folderKey, name: specNameFor(title, taken) };
      // A deleted spec of the same name must not lend this one its approvals.
      await this.ports.approvals.write(key, {});
      return this.write(key, 'requirements', { source }, signal);
    });
  }

  /** Writes a file, or writes it again: after an earlier one changed, or as the user asked. */
  draft(
    key: SpecKey,
    step: SpecStep,
    request: SpecDraftRequest,
    signal: AbortSignal,
  ): Promise<SpecOutcome> {
    return this.exclusive(signal, () => this.write(key, step, request, signal));
  }

  approve(key: SpecKey, step: SpecStep, revision: string): Promise<SpecOutcome> {
    return this.exclusive(undefined, async () => {
      await this.ports.files.save(key);
      const texts = await this.ports.files.read(key);
      const record = this.ports.approvals.read(key);
      const result = approveSpecStep(texts, record, step, revision);
      if (!result.ok) return { code: `approval-${result.refusal}`, key, step };
      if (step === 'tasks' && parseSpecTasks(texts.tasks ?? '').length === 0) {
        return { code: 'answer-no-tasks', key, step };
      }
      await this.ports.approvals.write(key, result.record);
      return { code: 'approved', key, step };
    });
  }

  /** Does one task: the given one, or the first that is still open. */
  runTask(key: SpecKey, number: number | undefined, signal: AbortSignal): Promise<SpecOutcome> {
    return this.exclusive(signal, () => this.work(key, number, signal));
  }

  /** Does the open tasks in order and stops at the first that does not end with a tick. */
  runAll(key: SpecKey, signal: AbortSignal): Promise<SpecOutcome> {
    return this.exclusive(signal, async () => {
      const open = (await this.look(key)).tasks.filter(({ done }) => !done).length;
      for (let turn = 0; turn < open; turn += 1) {
        const outcome = await this.work(key, undefined, signal);
        if (outcome.code !== 'ticked') return outcome;
        signal.throwIfAborted();
      }
      const { states } = await this.look(key);
      return { code: states.tasks === 'approved' ? 'all-done' : 'not-approved', key };
    });
  }

  /** The user says a task is done, whatever its check said. The file records exactly that. */
  confirmTask(key: SpecKey, number: number, signal: AbortSignal): Promise<SpecOutcome> {
    return this.exclusive(signal, async () => {
      const found = await this.findTask(key, number);
      if ('failed' in found) return found.failed;
      return this.tick(key, found.texts, found.task, { passed: [], confirmed: true }, signal);
    });
  }

  private async write(
    key: SpecKey,
    step: SpecStep,
    request: SpecDraftRequest,
    signal: AbortSignal,
  ): Promise<SpecOutcome> {
    const { agent, approvals, files } = this.ports;
    const texts = await files.read(key);
    const next = nextSpecStep(specStepStates(texts, approvals.read(key)));
    if (next !== undefined && SPEC_STEPS.indexOf(next) < SPEC_STEPS.indexOf(step)) {
      return { code: 'approval-earlier-step', key, step: next };
    }
    const prompt = buildSpecStepPrompt({
      step,
      texts,
      ...request,
      boundary: this.ports.boundary(),
    });
    const answer = await agent.draft(key, prompt, signal);
    signal.throwIfAborted();
    if (answer.kind !== 'answered') return { code: `answer-${answer.kind}`, key, step };
    const draft = this.settle(step, specAnswerText(answer.text), texts);
    if (!draft.ok) return { code: `answer-${draft.refusal}`, key, step };
    const written = await files.write(
      key,
      step,
      `${draft.text}\n`,
      this.ports.summary(key, step),
      signal,
    );
    if (written === undefined) return { code: 'not-written', key, step };
    // Bound to the files the model read, not to what they may have become since.
    const basedOn = specBasis(texts, step);
    await approvals.write(key, { ...approvals.read(key), [step]: { basedOn } });
    return { code: 'written', key, step };
  }

  private settle(step: SpecStep, answer: SpecAnswerResult, texts: SpecTexts): SpecAnswerResult {
    if (!answer.ok || step !== 'tasks') return answer;
    return parseSpecTasks(answer.text).length === 0
      ? { ok: false, refusal: 'no-tasks' }
      : { ok: true, text: settleSpecTicks(answer.text, texts.tasks) };
  }

  private async findTask(
    key: SpecKey,
    number: number | undefined,
  ): Promise<
    { readonly texts: SpecTexts; readonly task: SpecTask } | { readonly failed: SpecOutcome }
  > {
    const texts = await this.ports.files.read(key);
    if (specStepStates(texts, this.ports.approvals.read(key)).tasks !== 'approved') {
      return { failed: { code: 'not-approved', key } };
    }
    const tasks = parseSpecTasks(texts.tasks ?? '');
    const task =
      number === undefined
        ? tasks.find(({ done }) => !done)
        : tasks.find((candidate) => candidate.number === number);
    if (task === undefined) {
      return { failed: { code: number === undefined ? 'all-done' : 'no-such-task', key } };
    }
    return task.done ? { failed: { code: 'already-done', key, task } } : { texts, task };
  }

  private async work(
    key: SpecKey,
    number: number | undefined,
    signal: AbortSignal,
  ): Promise<SpecOutcome> {
    const { agent } = this.ports;
    const found = await this.findTask(key, number);
    if ('failed' in found) return found.failed;
    if (!agent.canChangeFiles()) return { code: 'plan-mode', key };
    const { task, texts } = found;
    const failureKey = this.failureKey(key, task);
    const prompt = buildSpecTaskPrompt({
      name: key.name,
      texts,
      task,
      failure: this.failures.get(failureKey),
      boundary: this.ports.boundary(),
    });
    const ended = await agent.work(key, prompt, signal);
    signal.throwIfAborted();
    if (ended !== 'completed') return { code: `run-${ended}`, key, task };
    // The check that runs is the approved one, or none: a run may have edited the file.
    if (!(await this.unchanged(key, texts))) return { code: 'changed-meanwhile', key, task };
    const checked = await this.check(key, task, signal);
    if ('failed' in checked) return checked.failed;
    this.failures.delete(failureKey);
    return this.tick(key, texts, task, checked.proof, signal);
  }

  private async check(key: SpecKey, task: SpecTask, signal: AbortSignal): Promise<CheckedTask> {
    const passed: string[] = [];
    for (const check of task.checks) {
      if (check.kind !== 'command') continue;
      const result = await this.ports.agent.check(check.command, signal);
      if (result.kind === 'refused') return { failed: { code: 'check-refused', key, task } };
      if (result.kind === 'failed') {
        this.failures.set(this.failureKey(key, task), result.detail);
        return { failed: { code: 'check-failed', key, task, detail: result.detail } };
      }
      passed.push(check.text);
    }
    const questions = task.checks.filter(({ kind }) => kind === 'person').map(({ text }) => text);
    if (questions.length === 0) return { proof: { passed, confirmed: false } };
    const confirmed = await this.ports.confirm(task, questions.join('\n'));
    return confirmed
      ? { proof: { passed, confirmed: true } }
      : { failed: { code: 'not-confirmed', key, task } };
  }

  /**
   * Ticks the task and carries the approval over to the ticked text.
   *
   * Only this one computed change keeps the approval. If the file is no longer
   * the approved one, or the user corrected the change while accepting it, the
   * new text has to be read and approved again.
   */
  private async tick(
    key: SpecKey,
    texts: SpecTexts,
    task: SpecTask,
    proof: Proof,
    signal: AbortSignal,
  ): Promise<SpecOutcome> {
    const { approvals, files } = this.ports;
    if (!(await this.unchanged(key, texts))) return { code: 'changed-meanwhile', key, task };
    const skippedCheck =
      proof.passed.length < task.checks.filter(({ kind }) => kind === 'command').length;
    const ticked = tickSpecTask(texts.tasks ?? '', task, {
      ...proof,
      skippedCheck,
      date: this.ports.today(),
    });
    const written = await files.write(
      key,
      'tasks',
      `${ticked}\n`,
      this.ports.summary(key, 'tasks', task),
      signal,
    );
    if (written === undefined) return { code: 'not-written', key, step: 'tasks', task };
    if (normalizeSpecText(written) !== normalizeSpecText(ticked)) {
      return { code: 'tick-edited', key, task };
    }
    const record = approvals.read(key);
    await approvals.write(key, {
      ...record,
      tasks: { ...record.tasks, approved: planTextRevision(normalizeSpecText(ticked) ?? '') },
    });
    return { code: 'ticked', key, task };
  }

  private async unchanged(key: SpecKey, texts: SpecTexts): Promise<boolean> {
    return sameTexts(await this.ports.files.read(key), texts);
  }

  private failureKey(key: SpecKey, task: SpecTask): string {
    return `${key.folderKey}\n${key.name}\n${task.title}`;
  }

  private async exclusive(
    signal: AbortSignal | undefined,
    step: () => Promise<SpecOutcome>,
  ): Promise<SpecOutcome> {
    if (this.busy) return { code: 'busy' };
    this.busy = true;
    try {
      return await step();
    } catch (error: unknown) {
      if (signal?.aborted === true) return { code: 'stopped' };
      throw error;
    } finally {
      this.busy = false;
      this.ports.changed();
    }
  }
}
