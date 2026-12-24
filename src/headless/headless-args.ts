import path from 'node:path';

import { parseFallbackModels } from '../core/fallback-model-list';
import { AGENT_ALL_TOOL_CATEGORIES } from '../sdk/permission-modes.constants';

import { checkedExtras } from './headless-args-extras';
import { checkedLimits } from './headless-args-limits';
import { checkedBudgets, loginFrom } from './headless-args-mcp';
import { checkedOptIn } from './headless-args-opt-in';
import { outputFlags } from './headless-args-output';
import { lastWithPromptFile } from './headless-args-prompt-file';
import { checkedSandbox } from './headless-args-sandbox';
import { checkedShell } from './headless-args-shell';
import {
  HEADLESS_BARE_FLAGS,
  HEADLESS_OUTPUT_FORMATS,
  HEADLESS_TOOL_CATEGORIES,
  HEADLESS_VALUE_FLAGS,
} from './headless-args.constants';
import { privateExcludeFor } from './headless-private-exclude';

import type { AgentAuth } from '../sdk/create-agent.types';
import type { AgentToolCategory } from '../sdk/workspace-toolkit.types';
import type { PromptFileReaders } from './headless-args-prompt-file.types';
import type {
  HeadlessEnvironment,
  HeadlessInvocation,
  HeadlessOutputFormat,
  HeadlessParse,
} from './headless-args.types';

/**
 * Reads an invocation, and names the mistake rather than guessing.
 *
 * A headless runner that invents a default for a missing prompt does the wrong
 * work silently, so every problem here is a `usage` result — exit 2 — before a
 * single request is made. `--json` is kept as the older spelling of
 * `--output-format json`, and `--prompt` of `-p`. `--prompt-file` reads the task from a
 * file (or standard input) for one too long to pass as an argument; `readers` replaces
 * the real file and standard input reads in tests.
 */
export function parseHeadlessArgs(
  argv: readonly string[],
  environment: HeadlessEnvironment,
  cwd: string,
  readers?: PromptFileReaders,
): HeadlessParse {
  const values = new Map<string, string[]>();
  const flags = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const entry = argv[index] ?? '';
    const field = HEADLESS_VALUE_FLAGS[entry];
    if (field === undefined) {
      if (!HEADLESS_BARE_FLAGS.includes(entry)) {
        return { kind: 'usage', message: `Unknown argument: ${entry}` };
      }
      flags.add(entry);
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || isFlag(value)) {
      return { kind: 'usage', message: `${entry} needs a value.` };
    }
    values.set(field, [...(values.get(field) ?? []), value]);
    index += 1;
  }
  if (flags.has('-h') || flags.has('--help')) return { kind: 'help' };
  return (
    sideCommandFrom(values, flags, cwd) ?? invocationFrom(values, flags, environment, cwd, readers)
  );
}

/** `--list-models` and `--mcp-login` need no prompt; undefined means an ordinary run. */
function sideCommandFrom(
  values: ReadonlyMap<string, readonly string[]>,
  flags: ReadonlySet<string>,
  cwd: string,
): HeadlessParse | undefined {
  const account = { backendUrl: values.get('backendUrl')?.at(-1), json: flags.has('--json') };
  if (flags.has('--list-models')) return { kind: 'list-models', request: account };
  if (flags.has('--usage')) return { kind: 'account-usage', request: account };
  return values.has('mcpLogin') ? loginFrom(values, cwd) : undefined;
}

/** The sandbox, the output flags and the tool limits, or the first message about a bad one. */
function checkedOutput(
  values: ReadonlyMap<string, readonly string[]>,
  flags: ReadonlySet<string>,
  cwd: string,
):
  | (Exclude<ReturnType<typeof checkedSandbox>, string> &
      Exclude<ReturnType<typeof outputFlags>, string> &
      Exclude<ReturnType<typeof checkedLimits>, string>)
  | string {
  const sandbox = checkedSandbox(values, flags);
  if (typeof sandbox === 'string') return sandbox;
  const output = outputFlags(values, flags, cwd);
  if (typeof output === 'string') return output;
  const limits = checkedLimits(values);
  return typeof limits === 'string' ? limits : { ...sandbox, ...output, ...limits };
}

function invocationFrom(
  values: ReadonlyMap<string, readonly string[]>,
  flags: ReadonlySet<string>,
  environment: HeadlessEnvironment,
  cwd: string,
  readers?: PromptFileReaders,
): HeadlessParse {
  const last = lastWithPromptFile(values, cwd, readers);
  if (typeof last === 'string') return { kind: 'usage', message: last };
  const checked = checkedFields(last, flags);
  if (typeof checked === 'string') return { kind: 'usage', message: checked };
  const extras = checkedExtras(values, flags, cwd);
  if (typeof extras === 'string') return { kind: 'usage', message: extras };
  const workspace = path.resolve(cwd, last('workspace') ?? '.');
  const exclude = privateExcludeFor(workspace, extras.privateExclude);
  if (typeof exclude === 'string') return { kind: 'usage', message: exclude };
  const budgets = checkedBudgets(values, cwd);
  if (typeof budgets === 'string') return { kind: 'usage', message: budgets };
  const shell = checkedShell(values, flags, checked.allowTools, extras.permissionMode);
  if (typeof shell === 'string') return { kind: 'usage', message: shell };
  const optIn = checkedOptIn({ values, flags, mode: extras.permissionMode }, shell.allowTools);
  if (typeof optIn === 'string') return { kind: 'usage', message: optIn };
  const output = checkedOutput(values, flags, cwd);
  if (typeof output === 'string') return { kind: 'usage', message: output };
  return {
    kind: 'run',
    invocation: {
      ...checked,
      ...extras,
      ...shell,
      ...optIn,
      ...budgets,
      ...output,
      ...(exclude === undefined ? {} : { privateExclude: exclude }),
      workspace,
      ...connectionFrom(values, last, environment),
      allowCommands: values.get('allowCommand') ?? [],
    },
  };
}

/** The model, provider and backend: the flag, else the environment (older `CLAW_LIVE_*` names last). */
function connectionFrom(
  values: ReadonlyMap<string, readonly string[]>,
  last: (field: string) => string | undefined,
  environment: HeadlessEnvironment,
): Pick<HeadlessInvocation, 'model' | 'provider' | 'backendUrl' | 'fallbackModels'> {
  const fallbackModels = parseFallbackModels(
    values.get('fallbackModel') ??
      (environment.CLAW_FALLBACK_MODELS === undefined ? [] : [environment.CLAW_FALLBACK_MODELS]),
  );
  return {
    ...(fallbackModels.length === 0 ? {} : { fallbackModels }),
    model: last('model') ?? environment.CLAW_MODEL ?? environment.CLAW_LIVE_MODEL,
    provider: last('provider') ?? environment.CLAW_PROVIDER ?? environment.CLAW_LIVE_PROVIDER,
    backendUrl:
      last('backendUrl') ?? environment.CLAW_BACKEND_URL ?? environment.CLAW_LIVE_BACKEND_URL,
  };
}

/** The fields that can be wrong, validated; a string names the first mistake. */
function checkedFields(
  last: (field: string) => string | undefined,
  flags: ReadonlySet<string>,
): Pick<HeadlessInvocation, 'prompt' | 'outputFormat' | 'allowTools' | 'maxTurns'> | string {
  const prompt = last('prompt');
  if (prompt === undefined || prompt.trim().length === 0) {
    return 'A prompt is required: -p "<task>" or --prompt-file <file>.';
  }
  const outputFormat = last('outputFormat') ?? (flags.has('--json') ? 'json' : 'text');
  if (!isOutputFormat(outputFormat)) {
    return '--output-format must be one of text, json, stream-json.';
  }
  const allowTools = parseToolList(
    last('allowTools'),
    defaultTools(last, flags.has('--pull-requests')),
  );
  if (typeof allowTools === 'string') return allowTools;
  const maxTurns = parseMaxTurns(last('maxTurns'));
  if (typeof maxTurns === 'string') return maxTurns;
  return { prompt, outputFormat, allowTools, maxTurns };
}

/** The granted categories, or the message naming the one that is not a category. */
export function parseToolList(
  raw: string | undefined,
  fallback: readonly AgentToolCategory[] = ['read', 'git'],
): readonly AgentToolCategory[] | string {
  if (raw === undefined) return fallback;
  const names = raw
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  const categories: AgentToolCategory[] = [];
  for (const name of names) {
    const category = HEADLESS_TOOL_CATEGORIES.find((candidate) => candidate === name);
    if (category === undefined) {
      return `Unknown tool category "${name}". Use ${HEADLESS_TOOL_CATEGORIES.join(', ')}.`;
    }
    categories.push(category);
  }
  return categories;
}

/**
 * What `--allow-tools` means when absent. Naming MCP servers is the request to
 * use them, and a permission mode is the request to be asked rather than
 * refused, so each widens the default; without either it stays read and git.
 * A host list is the request for its tool: `--browser-allow-host` adds
 * `browser`, `--http-allow-host` adds `http` (and `http-write`, but only under
 * a permission mode, where every write is put to an approver); `--pull-requests`
 * adds the same two for `workspace.pr`. `shell`, `ssh`, `contract` and
 * `agents` are never a default: they need `--allow-tools` by name or their own switch.
 */
function defaultTools(
  last: (field: string) => string | undefined,
  pullRequests: boolean,
): readonly AgentToolCategory[] {
  const moded = last('permissionMode') !== undefined;
  const base: readonly AgentToolCategory[] = moded ? AGENT_ALL_TOOL_CATEGORIES : ['read', 'git'];
  const mcp: readonly AgentToolCategory[] = moded || last('mcpConfig') === undefined ? [] : ['mcp'];
  const browser: readonly AgentToolCategory[] =
    last('browserAllowHost') === undefined ? [] : ['browser'];
  const http: readonly AgentToolCategory[] =
    last('httpAllowHost') === undefined && !pullRequests
      ? []
      : moded
        ? ['http', 'http-write']
        : ['http'];
  return [...base, ...mcp, ...http, ...browser];
}

export function parseMaxTurns(raw: string | undefined): number | undefined | string {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 1_000) {
    return '--max-turns must be a whole number from 1 to 1000.';
  }
  return value;
}

/** A value that is itself a flag means the real value was forgotten. */
function isFlag(value: string): boolean {
  return HEADLESS_VALUE_FLAGS[value] !== undefined || HEADLESS_BARE_FLAGS.includes(value);
}

function isOutputFormat(value: string): value is HeadlessOutputFormat {
  return HEADLESS_OUTPUT_FORMATS.some((format) => format === value);
}

/**
 * The credential from the environment, or nothing.
 *
 * A token wins over email and password when both are set: it is the narrower
 * grant. The older `CLAW_LIVE_*` names are still read so existing pipelines
 * keep working.
 */
export function authFromEnvironment(environment: HeadlessEnvironment): AgentAuth | undefined {
  const token = environment.CLAW_TOKEN;
  const refreshToken = environment.CLAW_REFRESH_TOKEN;
  if (token !== undefined && token.length > 0) {
    return refreshToken === undefined || refreshToken.length === 0
      ? { token }
      : { token, refreshToken };
  }
  const email = environment.CLAW_EMAIL ?? environment.CLAW_LIVE_EMAIL;
  const password = environment.CLAW_PASSWORD ?? environment.CLAW_LIVE_PASSWORD;
  if (email === undefined || password === undefined) return undefined;
  if (email.length === 0 || password.length === 0) return undefined;
  return { email, password };
}
