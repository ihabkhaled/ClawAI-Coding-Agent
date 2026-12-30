import type { ModelEffort } from './model-effort';

// Every chat request, V1 and runtime. Written as a pattern: a quoted route reads as a new caller of the old engine.
const CHAT_PATH = /\/chat-messages(?:[/?]|$)/u;

/**
 * How hard the model itself should think, sent with every chat request once the user picked a level. The run size
 * is not a pick, so a default run sends nothing. A server that predates the header ignores it.
 */
export function effortHeaders(
  path: string,
  effort: ModelEffort | undefined,
): Record<string, string> {
  return effort === undefined || !CHAT_PATH.test(path) ? {} : { 'X-Claw-Effort': effort };
}

/** A fetch that adds the header, reading the pick on every request. */
export function effortFetch(effort: () => ModelEffort | undefined): typeof fetch {
  return async (input, init) =>
    await fetch(input, {
      ...init,
      headers: {
        ...(init?.headers as Record<string, string> | undefined),
        ...effortHeaders(input instanceof Request ? input.url : String(input), effort()),
      },
    });
}
