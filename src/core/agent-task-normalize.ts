import type { AgentTaskStatus } from './agent-tasks';

/**
 * Repairs the common, harmless deviations in a task list a model wrote, before
 * `agentTaskListSchema` (which stays strict) sees it.
 *
 * Every rule here is a shape a model actually sends: a status spelled the way
 * it reads in prose ("in progress", "doing", "completed", "todo"), a bare
 * string instead of an object, a task with no id, a field belonging to another
 * operation, an empty note, two tasks marked in progress at once, or a title
 * past the 200-character cap.
 *
 * Input that is not an array is passed through unchanged, so a real mistake is
 * still reported by the schema rather than swallowed here.
 */
const MAX_TITLE_LENGTH = 200;

const STATUS_ALIASES: Readonly<Record<string, AgentTaskStatus>> = {
  in_progress: 'in-progress',
  'in progress': 'in-progress',
  doing: 'in-progress',
  completed: 'done',
  complete: 'done',
  todo: 'pending',
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function normalizeStatus(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return STATUS_ALIASES[value.trim().toLowerCase()] ?? value;
}

function normalizeTitle(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > MAX_TITLE_LENGTH ? trimmed.slice(0, MAX_TITLE_LENGTH) : trimmed;
}

function normalizeNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * Keeps only id, title, status and a non-empty note. A bare string becomes a
 * pending task whose title is that string, and a task with no usable id takes
 * its position: t1, t2, and so on.
 */
function normalizeTask(entry: unknown, position: number): unknown {
  const record = typeof entry === 'string' ? { title: entry } : asRecord(entry);
  if (record === undefined) return entry;

  const rawId = record.id;
  const id = typeof rawId === 'string' && rawId.trim().length > 0 ? rawId : `t${String(position)}`;
  const normalized: Record<string, unknown> = {
    id,
    title: normalizeTitle(record.title),
    // A bare string is the only entry that supplies its own pending status;
    // an object task missing one is a real mistake the schema reports.
    status: normalizeStatus(typeof entry === 'string' ? 'pending' : record.status),
  };
  const note = normalizeNote(record.note);
  if (note !== undefined) normalized.note = note;
  return normalized;
}

export function normalizeAgentTasks(input: unknown): unknown {
  if (!Array.isArray(input)) return input;

  let inProgressSeen = false;
  return input.map((entry, index) => {
    const task = normalizeTask(entry, index + 1);
    const record = asRecord(task);
    if (record?.status !== 'in-progress') return task;
    // One task in progress is the invariant the schema enforces; the first one
    // wins and the rest wait as pending rather than failing the whole call.
    if (inProgressSeen) return { ...record, status: 'pending' };
    inProgressSeen = true;
    return task;
  });
}
