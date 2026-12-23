import { parseGoalCheckCommand } from './goal-check';
import { planLines } from './plan-comment';

import type { SpecTask, SpecTaskCheck, SpecTaskProof } from './spec-tasks.types';

const TASK_LINE = /^[-*] \[([ xX])\] (.+)$/u;
const CHECK_LINE = /^\s+[-*] Check:(.*)$/iu;
const DONE_LINE = /^\s+[-*] Done:(.*)$/iu;
const COMMAND = /^`([^`]+)`$/u;

/** A check in backquotes is a command; anything else is a sentence the user judges. */
function checkFrom(value: string): SpecTaskCheck {
  const text = value.trim();
  const typed = COMMAND.exec(text)?.[1]?.trim();
  const command = typed === undefined ? undefined : parseGoalCheckCommand(typed);
  return typed === undefined || command === undefined
    ? { kind: 'person', text }
    : { kind: 'command', text: typed, command };
}

function taskFrom(lines: readonly string[], start: number, number: number): SpecTask | undefined {
  const match = TASK_LINE.exec(lines[start] ?? '');
  if (match === null) return undefined;
  let end = start + 1;
  while (end < lines.length && /^(?:\s|$)/u.test(lines[end] ?? '')) end += 1;
  while (end > start + 1 && (lines[end - 1] ?? '').trim() === '') end -= 1;
  const under = lines.slice(start + 1, end);
  const checks = under.flatMap((line) => {
    const value = CHECK_LINE.exec(line)?.[1];
    return value === undefined ? [] : [checkFrom(value)];
  });
  const note = under.map((line) => DONE_LINE.exec(line)?.[1]?.trim()).find(Boolean);
  return {
    number,
    title: (match[2] ?? '').trim(),
    details: under
      .filter((line) => !DONE_LINE.test(line))
      .join('\n')
      .trimEnd(),
    done: match[1] !== ' ',
    ...(note === undefined ? {} : { doneNote: note }),
    checks: checks.length === 0 ? [{ kind: 'person', text: '' }] : checks,
    startLine: start,
    endLine: end,
  };
}

/** The check-box list of `tasks.md`. Only boxes at the start of a line are tasks. */
export function parseSpecTasks(text: string): readonly SpecTask[] {
  const lines = planLines(text);
  const tasks: SpecTask[] = [];
  for (let line = 0; line < lines.length; line += 1) {
    const task = taskFrom(lines, line, tasks.length + 1);
    if (task === undefined) continue;
    tasks.push(task);
    line = task.endLine - 1;
  }
  return tasks;
}

/** The note is one line of the user's file: a check cannot add lines of its own. */
export function specProofNote(proof: SpecTaskProof): string {
  const parts = proof.passed.map((check) => `check passed: \`${check}\``);
  if (proof.confirmed) {
    parts.push(
      proof.skippedCheck
        ? 'confirmed by a person, without a passing check'
        : 'confirmed by a person',
    );
  }
  return `${parts.join('; ')} (${proof.date})`.replaceAll(/\s+/gu, ' ');
}

function withBox(text: string, task: SpecTask, note: string | undefined): string {
  const lines = planLines(text);
  const box = note === undefined ? '[ ]' : '[x]';
  const title = (lines[task.startLine] ?? '').replace(/\[[ xX]\]/u, box);
  const under = lines
    .slice(task.startLine + 1, task.endLine)
    .filter((line) => !DONE_LINE.test(line));
  lines.splice(
    task.startLine,
    task.endLine - task.startLine,
    title,
    ...under,
    ...(note === undefined ? [] : [`  - Done: ${note}`]),
  );
  return lines.join('\n');
}

/** Ticks one task and writes down what finished it. */
export function tickSpecTask(text: string, task: SpecTask, proof: SpecTaskProof): string {
  return withBox(text, task, specProofNote(proof));
}

/**
 * Takes away every tick a model wrote.
 *
 * Only a passed check or the user finishes a task, so a new list starts open.
 * A task that is word for word one the user's list already had as finished
 * keeps that tick and its note.
 */
export function settleSpecTicks(draft: string, previous: string | undefined): string {
  const finished = new Map(
    (previous === undefined ? [] : parseSpecTasks(previous))
      .filter((task) => task.done)
      .map((task) => [`${task.title}\n${task.details}`, task.doneNote ?? 'ticked by hand']),
  );
  // From the end, so the line numbers of the tasks still to do stay right.
  return parseSpecTasks(draft).reduceRight(
    (text, task) => withBox(text, task, finished.get(`${task.title}\n${task.details}`)),
    draft,
  );
}
