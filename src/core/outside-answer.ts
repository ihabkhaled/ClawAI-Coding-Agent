import {
  OUTSIDE_ANSWER_KEYS,
  OUTSIDE_ANSWER_READ_LIMIT,
  OUTSIDE_ANSWER_READ_PAGES,
} from './outside-answer.constants';

import type { OutsideAnswerRow } from './outside-answer.types';

function says(value: unknown): boolean {
  if (value === true) return true;
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'object' && value !== null && Object.keys(value).length > 0;
}

/**
 * Whether a stored answer says the server used a connected app, the web or
 * another tool for it. The newer engine does that work on the server and sends
 * no event the editor could mark the conversation from.
 */
export function builtFromOutsideText(metadata: unknown): boolean {
  if (typeof metadata !== 'object' || metadata === null) return false;
  const searchFirst: unknown = Reflect.get(metadata, 'searchFirst');
  return (
    OUTSIDE_ANSWER_KEYS.some((key) => says(Reflect.get(metadata, key))) ||
    (typeof searchFirst === 'object' &&
      searchFirst !== null &&
      Reflect.get(searchFirst, 'applied') === true)
  );
}

/**
 * Reads the history newest first, page by page: an agent run stores two rows per
 * tool call, so one page is not a conversation. One longer than every page read
 * counts as holding outside text.
 */
export async function historyHoldsOutsideText(
  readPage: (before?: string) => Promise<readonly OutsideAnswerRow[]>,
): Promise<boolean> {
  let before: string | undefined;
  for (let page = 0; page < OUTSIDE_ANSWER_READ_PAGES; page += 1) {
    const messages = await readPage(before);
    const holds = messages.some(
      ({ role, metadata }) => role === 'ASSISTANT' && builtFromOutsideText(metadata),
    );
    if (holds) return true;
    if (messages.length < OUTSIDE_ANSWER_READ_LIMIT) return false;
    before = messages.at(-1)?.id;
  }
  return true;
}
