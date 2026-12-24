import { createHash } from 'node:crypto';

import {
  APPROVAL_NOT_SHOWABLE_MESSAGE,
  BROWSER_PAGE_ACTIONS,
  CARD_LINE_CHARACTERS,
  CODE_IN_HIDDEN_TEXT,
  COMPUTED_VALUE,
  FIRST_ARGUMENTS,
  HIDDEN_MARK,
  LONG_LINE_RUN,
  LONG_SPACE_RUN,
  MCP_TARGET_CHARACTERS,
  MCP_TARGET_KEYS,
  MCP_TARGETS_SHOWN,
  REVIEW_LINE_CHARACTERS,
  SECRET_HEADER_NAME,
  SHOWN_FINGERPRINT_CHARACTERS,
  TOOLS_THAT_RUN_TEXT,
  UNSEEN_CHARACTERS,
} from './approval-card.constants';
import { MCP_SENSITIVE_FLAG_PATTERN } from './mcp/mcp-launch.constants';
import { MCP_TOOL_NAME } from './mcp/mcp.constants';
import { redactText, redactValue, vendorKeyPattern } from './redaction';
import { redactWebTokens } from './redaction-linear';
import { canonicalJson } from './runtime/runtime-tool-result';
import { isSshRemoteOperation } from './ssh-read-command';
import {
  SSH_DEFAULT_LOG_LINES,
  SSH_READ_TOOL_NAME,
  SSH_REMOTE_COMMANDS,
} from './ssh-read.constants';

import type { ApprovalCardLabels } from './approval-card.types';
import type { ToolInvocation } from './runtime/runtime-tool-contracts';

type CardInvocation = Pick<ToolInvocation, 'toolName' | 'operation' | 'arguments'>;

/** The hash of exactly these arguments, whatever order their names came in. */
export function approvalArgumentHash(argumentsValue: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(argumentsValue)).digest('hex')}`;
}

/** The text with every unseen character spelled out and long padding counted. */
export function visibleText(value: string): string {
  return value
    .replaceAll('\r\n', '\n')
    .replace(UNSEEN_CHARACTERS, (character) =>
      character === '\n' || character === '\t'
        ? character
        : `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`,
    )
    .replace(LONG_SPACE_RUN, (run) => `[␠×${String(run.length)}]`)
    .replace(LONG_LINE_RUN, (run) => `\n[⏎×${String(run.length)}]\n`);
}

/** Text nobody runs, such as a diff or a description: secrets hidden, the rest visible. */
export function reviewText(value: string): string {
  return visibleText(redactText(value));
}

/**
 * What stands in for one hidden part of text that is run. A plain value becomes
 * the mark. A computed one (`$(…)`, a variable) is code, so it is shown with only
 * known token shapes hidden. Anything else that could run refuses the call:
 * hiding it would hide what is being approved.
 */
function concealed(part: string): string {
  if (!CODE_IN_HIDDEN_TEXT.test(part)) return HIDDEN_MARK;
  if (!COMPUTED_VALUE.test(part)) throw new Error(APPROVAL_NOT_SHOWABLE_MESSAGE);
  return redactWebTokens(part.replace(vendorKeyPattern, HIDDEN_MARK));
}

/** Redacts text that is run, looking at each part the redactor would hide. */
function redactRunnable(text: string): string {
  const masked = redactText(text);
  if (masked === text) return text;
  const [first = '', ...rest] = masked.split(HIDDEN_MARK);
  let shown = first;
  let position = first.length;
  for (const [index, piece] of rest.entries()) {
    const last = index === rest.length - 1;
    // Two marks side by side: the next piece ends both.
    if (piece === '' && !last) continue;
    const found = last ? text.length - piece.length : text.indexOf(piece, position);
    const end = found < position ? text.length : found;
    shown += `${concealed(text.slice(position, end))}${piece}`;
    position = end + piece.length;
  }
  return shown;
}

function shownString(value: string, secret: boolean, runs: boolean): string {
  if (secret) return runs ? concealed(value) : HIDDEN_MARK;
  return runs ? redactRunnable(value) : redactText(value);
}

/** One value per line, quoted; several lines as a barred block, so none can pose as a field. */
function field(name: string, value: string): string {
  if (!value.includes('\n')) return `${name}: ${visibleText(JSON.stringify(value))}`;
  const lines = visibleText(value).split('\n');
  return [`${name}:`, ...lines.map((line) => `│ ${line}`)].join('\n');
}

function shownName(name: string): string {
  return /^[\w-]+$/u.test(name) ? name : visibleText(JSON.stringify(name));
}

function isSecretName(name: string, parent: string): boolean {
  if (parent === 'headers' && SECRET_HEADER_NAME.test(name)) return true;
  return JSON.stringify(redactValue({ [name]: '' })).includes(HIDDEN_MARK);
}

interface CardValue {
  /** The path shown, such as `headers.accept`. */
  readonly name: string;
  readonly value: unknown;
  /** The last name on the path, for rules about what is inside it. */
  readonly parent: string;
  readonly secret: boolean;
  readonly runs: boolean;
}

function listLines(entry: CardValue, values: readonly unknown[]): string[] {
  if (values.length === 0) return [`${entry.name}: []`];
  return values.flatMap((value, index) => {
    const previous = values[index - 1];
    const afterFlag = typeof previous === 'string' && MCP_SENSITIVE_FLAG_PATTERN.test(previous);
    return valueLines({
      ...entry,
      name: `${entry.name}[${String(index)}]`,
      value,
      secret: entry.secret || afterFlag,
    });
  });
}

/** Every leaf of a value, one field each. Nothing is left out or shortened. */
function valueLines(entry: CardValue): string[] {
  const { name, value, runs } = entry;
  if (typeof value === 'string') return [field(name, shownString(value, entry.secret, runs))];
  if (Array.isArray(value)) return listLines(entry, value);
  if (value === null || typeof value !== 'object') return [`${name}: ${JSON.stringify(value)}`];
  const members = Object.entries(value);
  if (members.length === 0) return [`${name}: {}`];
  return members.flatMap(([key, member]) =>
    valueLines({
      name: name === '' ? shownName(key) : `${name}.${shownName(key)}`,
      value: member,
      parent: key,
      secret: entry.secret || isSecretName(key, entry.parent),
      runs,
    }),
  );
}

/** Any value in full, for the cards that describe more than a tool call. */
export function approvalValueText(value: unknown, runs: boolean): string {
  return valueLines({ name: '', value, parent: '', secret: false, runs }).join('\n');
}

/** Text that is run, such as one SQL statement, as it may be shown. */
export function runnableText(value: string): string {
  return visibleText(redactRunnable(value));
}

function ordered(argumentsValue: CardInvocation['arguments']): Record<string, unknown> {
  const rank = (name: string): number => {
    const index = FIRST_ARGUMENTS.indexOf(name);
    return index < 0 ? FIRST_ARGUMENTS.length : index;
  };
  return Object.fromEntries(
    Object.entries(argumentsValue).sort(([left], [right]) => rank(left) - rank(right)),
  );
}

/** What the operation name means on the server; the call itself never carries a command. */
function sshLines(invocation: CardInvocation, labels: ApprovalCardLabels): string[] {
  const { operation } = invocation;
  if (invocation.toolName !== SSH_READ_TOOL_NAME || !isSshRemoteOperation(operation)) return [];
  const { service, lines } = invocation.arguments;
  const command = SSH_REMOTE_COMMANDS[operation]
    .replace('{lines}', () => String(typeof lines === 'number' ? lines : SSH_DEFAULT_LOG_LINES))
    .replace('{service}', () => (typeof service === 'string' ? service : '?'));
  return [labels.remoteCommand(visibleText(JSON.stringify(redactText(command))))];
}

/** The host as it will be contacted: a look-alike name shows in its encoded form. */
function hostLines(invocation: CardInvocation, labels: ApprovalCardLabels): string[] {
  const { url } = invocation.arguments;
  if (typeof url !== 'string' || !URL.canParse(url)) return [];
  const { host } = new URL(url);
  return host === '' ? [] : [labels.host(visibleText(host))];
}

const MCP_WALK_DEPTH = 12; // invariant(display): deeper arguments are still on the card in full

function mcpUrlHost(value: string): string | undefined {
  if (!URL.canParse(value)) return undefined;
  const { protocol, host } = new URL(value);
  return (protocol === 'http:' || protocol === 'https:') && host !== ''
    ? visibleText(host)
    : undefined;
}

function mcpNamedTarget(key: string, member: unknown): string | undefined {
  if (typeof member !== 'string' || !MCP_TARGET_KEYS.has(key.toLowerCase())) return undefined;
  return Array.from(reviewText(member)).slice(0, MCP_TARGET_CHARACTERS).join('');
}

function memberEntries(value: unknown): [string, unknown][] {
  if (Array.isArray(value)) return value.map((item, index) => [String(index), item]);
  return value !== null && typeof value === 'object' ? Object.entries(value) : [];
}

/** Every http(s) host and every named target inside an MCP call's own arguments. */
function mcpTargetList(value: unknown, depth = 0, seen = new Set<string>()): string[] {
  if (depth > MCP_WALK_DEPTH || seen.size >= MCP_TARGETS_SHOWN) return [...seen];
  const found: (string | undefined)[] = [];
  if (typeof value === 'string') found.push(mcpUrlHost(value));
  for (const [key, member] of memberEntries(value)) {
    found.push(mcpNamedTarget(key, member));
    mcpTargetList(member, depth + 1, seen);
  }
  for (const shown of found) {
    if (shown !== undefined && seen.size < MCP_TARGETS_SHOWN) seen.add(shown);
  }
  return [...seen];
}

/** What an MCP call is and what it names: the server, the tool and the targets inside its arguments. */
function mcpLines(invocation: CardInvocation, labels: ApprovalCardLabels): string[] {
  if (invocation.toolName !== MCP_TOOL_NAME || invocation.operation !== 'call') return [];
  const { server, tool, arguments: inner } = invocation.arguments;
  const targets = mcpTargetList(inner);
  return [
    ...(typeof server === 'string' ? [labels.mcpServer(reviewText(server))] : []),
    ...(typeof tool === 'string' ? [labels.mcpTool(reviewText(tool))] : []),
    ...(targets.length === 0 ? [] : [labels.mcpTargets(targets.join(', '))]),
  ];
}

function pageLines(
  invocation: CardInvocation,
  labels: ApprovalCardLabels,
  pageOrigin: string | undefined,
): string[] {
  if (invocation.toolName !== 'workspace.browser') return [];
  if (!BROWSER_PAGE_ACTIONS.has(invocation.operation)) return [];
  return [pageOrigin === undefined ? labels.pageUnknown() : labels.page(visibleText(pageOrigin))];
}

/**
 * Everything a person approves for one tool call: where it goes, every argument
 * and the fingerprint of exactly these arguments. Secrets are hidden and unseen
 * characters spelled out. Throws when hiding a secret would also hide code.
 */
export function approvalCardText(
  invocation: CardInvocation,
  labels: ApprovalCardLabels,
  pageOrigin?: string,
): string {
  const runs = TOOLS_THAT_RUN_TEXT.has(invocation.toolName);
  const hash = approvalArgumentHash(invocation.arguments);
  const argumentLines =
    Object.keys(invocation.arguments).length === 0
      ? []
      : [approvalValueText(ordered(invocation.arguments), runs)];
  return [
    ...hostLines(invocation, labels),
    ...pageLines(invocation, labels, pageOrigin),
    ...sshLines(invocation, labels),
    ...mcpLines(invocation, labels),
    ...argumentLines,
    labels.fingerprint(hash.slice(0, SHOWN_FINGERPRINT_CHARACTERS)),
  ].join('\n');
}

/** The same text with long lines wrapped, so the editor draws all of it. */
export function wrapForReview(text: string): string {
  return text
    .split('\n')
    .flatMap((line) => {
      const characters = Array.from(line);
      const parts: string[] = [];
      for (let start = 0; start < characters.length; start += REVIEW_LINE_CHARACTERS) {
        const part = characters.slice(start, start + REVIEW_LINE_CHARACTERS).join('');
        parts.push(start === 0 ? part : `↪ ${part}`);
      }
      return parts.length === 0 ? [''] : parts;
    })
    .join('\n');
}

/**
 * Cuts each line longer than the card allows and says how much was left out.
 * The cut is on a code point, so an emoji is never split. The full text is not
 * lost: the host keeps it for the review document.
 */
export function shortenLongValues(text: string): { text: string; shortened: boolean } {
  let shortened = false;
  const lines = text.split('\n').map((line) => {
    if (line.length <= CARD_LINE_CHARACTERS) return line;
    const points = Array.from(line);
    if (points.length <= CARD_LINE_CHARACTERS) return line;
    shortened = true;
    const dropped = points.length - CARD_LINE_CHARACTERS;
    return `${points.slice(0, CARD_LINE_CHARACTERS).join('')} … [${String(dropped)} more characters, all in the full text]`;
  });
  return { text: lines.join('\n'), shortened };
}
