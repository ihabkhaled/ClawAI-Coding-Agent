import { CHAT_PLACEHOLDER_PROMPT } from './chat-cli.constants';
import { parseHeadlessArgs } from './headless-args';

import type { HeadlessEnvironment, HeadlessInvocation } from './headless-args.types';

export type ChatParse =
  | { readonly kind: 'help' }
  | { readonly kind: 'usage'; readonly message: string }
  | {
      readonly kind: 'chat';
      readonly invocation: HeadlessInvocation;
      /** `-p`, when given: the first message. */
      readonly first?: string;
    };

/** The flags that belong to one run with one printed answer, named for the message that refuses them. */
function refusedFlag(invocation: HeadlessInvocation): string | undefined {
  if (invocation.outputFormat !== 'text') return '--output-format and --json';
  if (invocation.outputSchemaFile !== undefined) return '--output-schema';
  if (invocation.answerFile !== undefined) return '--answer-file';
  if (invocation.quiet === true) return '--quiet';
  if (invocation.stdin !== undefined) return '--stdin and --no-stdin';
  return invocation.maxSpendMicroUsd === undefined ? undefined : '--max-spend';
}

/**
 * The arguments of `clawai chat`: those of `clawai -p`, with the task optional.
 * Without a permission mode the mode is `ask`, so what a run does to files or
 * commands is shown and waits for a yes, and nothing is granted by default.
 */
export function parseChatArgs(
  argv: readonly string[],
  environment: HeadlessEnvironment,
  cwd: string,
): ChatParse {
  if (argv.includes('-h') || argv.includes('--help')) return { kind: 'help' };
  const hasPrompt = argv.includes('-p') || argv.includes('--prompt');
  const moded = argv.includes('--permission-mode') ? argv : [...argv, '--permission-mode', 'ask'];
  const parsed = parseHeadlessArgs(
    hasPrompt ? moded : [...moded, '-p', CHAT_PLACEHOLDER_PROMPT],
    environment,
    cwd,
  );
  if (parsed.kind === 'usage') return parsed;
  if (parsed.kind !== 'run') {
    return { kind: 'usage', message: 'That option starts no chat. Use it without chat.' };
  }
  const refused = refusedFlag(parsed.invocation);
  if (refused !== undefined) {
    return { kind: 'usage', message: `${refused} belongs to clawai -p, not to the chat.` };
  }
  return {
    kind: 'chat',
    invocation: parsed.invocation,
    ...(hasPrompt ? { first: parsed.invocation.prompt } : {}),
  };
}
