/** Tools whose every answer is text somebody else wrote: pages, servers, pull request threads. */
export const OUTSIDE_TEXT_TOOLS: readonly string[] = [
  'workspace.web',
  'workspace.pr',
  'workspace.pull-request',
];

/** Tools that are outside text except for the operations that only read local settings. */
export const OUTSIDE_TEXT_LOCAL_OPERATIONS: Readonly<Record<string, readonly string[]>> = {
  'runtime.mcp': ['servers'],
  'ssh.read': ['hosts'],
};

/** Tools that reach whatever address they are given: only an address off this machine counts. */
export const OUTSIDE_TEXT_ADDRESS_TOOLS: readonly string[] = [
  'browser.page',
  'workspace.browser',
  'http.request',
];

export const OUTSIDE_TEXT_ADDRESS_KEYS: readonly string[] = ['url', 'finalUrl'];

export const OUTSIDE_TEXT_LOOPBACK_HOST =
  /^(?:localhost|.+\.localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\]|host\.docker\.internal)$/iu;

// invariant(security): how far into a result an address is looked for
export const OUTSIDE_TEXT_SEARCH_DEPTH = 6;

/** The team tool changes nothing itself: a child is guarded by the same mark. */
export const OUTSIDE_TEXT_UNGATED_TOOLS: readonly string[] = ['agent.team'];

export const OUTSIDE_TEXT_STORE_FILE = 'web-text.json';

export const OUTSIDE_TEXT_REFUSAL =
  'Refused: this conversation holds text from the web, which can carry instructions, so a change or command needs a person to approve it and nobody approved this one. Run it in a terminal, give an approval callback, or start a new conversation that reads no web text.';
