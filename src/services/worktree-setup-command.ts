import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { RuntimeToolDispatcher } from './runtime-tool-dispatcher';
import {
  WORKTREE_SETUP_BUDGET,
  WORKTREE_SETUP_DETAIL_CHARACTERS,
  WORKTREE_SETUP_OUTPUT_BYTES,
  WORKTREE_SETUP_TIMEOUT_MS,
} from './worktree-setup-command.constants';

import type { FeatureHost } from './feature-host.types';

const COMMAND_TOOL_NAME = 'workspace.command';

/** A program and its arguments, as separate entries: no shell reads them. Empty means none. */
export const worktreeSetupCommandSchema = z.array(z.string().min(1).max(4_096)).max(100);

const commandOutputSchema = z.object({
  exitCode: z.number().nullable(),
  stdout: z.string().default(''),
  stderr: z.string().default(''),
});

export type WorktreeSetupResult =
  | { readonly kind: 'passed' }
  | { readonly kind: 'refused' }
  | { readonly kind: 'failed'; readonly detail: string };

/**
 * Runs the user's set-up command inside a new worktree, the way the agent's own
 * commands run: the policy decides, the approval card is shown when the mode
 * asks, the user's hooks and the command sandbox apply, and output is redacted.
 */
export async function runWorktreeSetup(
  host: Pick<FeatureHost, 'studio'>,
  command: readonly string[],
  rootKey: string,
  signal: AbortSignal,
): Promise<WorktreeSetupResult> {
  const { studio } = host;
  const [executable, ...arguments_] = command;
  const definition = studio.router.definitions().find(({ name }) => name === COMMAND_TOOL_NAME);
  if (executable === undefined || definition === undefined) return { kind: 'refused' };
  const runId = `worktree-setup:${randomUUID()}`;
  const turnId = `turn:${randomUUID()}`;
  const epochs = { ...studio.epochs };
  const dispatcher = new RuntimeToolDispatcher({
    budget: WORKTREE_SETUP_BUDGET,
    consumeModelLifecycleBudget: false,
    currentEpochs: () => studio.epochs,
    definitions: [definition],
    epochs,
    executor: studio.router,
    hooks: studio.hooks,
    now: Date.now,
    policy: studio.policy,
    receiptId: () => `receipt:${randomUUID()}`,
    runId,
    startedAtMs: Date.now(),
    turnId,
  });
  const result = await dispatcher.dispatch(
    {
      schemaVersion: '2.0',
      invocationId: `invocation:${randomUUID()}`,
      runId,
      turnId,
      toolName: COMMAND_TOOL_NAME,
      toolVersion: definition.version,
      operation: 'run',
      arguments: {
        executable,
        arguments: arguments_,
        cwdRootKey: rootKey,
        cwd: '.',
        timeoutMs: WORKTREE_SETUP_TIMEOUT_MS,
        outputLimitBytes: WORKTREE_SETUP_OUTPUT_BYTES,
        expectedEffect: 'install',
      },
      targetId: 'target:workspace',
      epochs,
      idempotencyKey: `worktree-setup:${randomUUID()}`,
      requestedAt: new Date().toISOString(),
    },
    { action: 'final' },
    signal,
  );
  signal.throwIfAborted();
  if (result.status === 'denied') return { kind: 'refused' };
  const output = commandOutputSchema.safeParse(result.structured);
  if (result.status !== 'succeeded' || !output.success)
    return { kind: 'failed', detail: result.error?.message ?? '' };
  const { exitCode, stderr, stdout } = output.data;
  if (exitCode === 0) return { kind: 'passed' };
  const text = [stdout, stderr].filter((part) => part !== '').join('\n');
  return { kind: 'failed', detail: text.slice(-WORKTREE_SETUP_DETAIL_CHARACTERS).trim() };
}
