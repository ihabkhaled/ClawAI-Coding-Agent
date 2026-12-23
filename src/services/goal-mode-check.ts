import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import {
  GOAL_CHECK_BUDGET,
  GOAL_CHECK_DETAIL_CHARACTERS,
  GOAL_CHECK_OUTPUT_BYTES,
  GOAL_CHECK_TIMEOUT_MS,
} from './goal-mode.constants';
import { RuntimeToolDispatcher } from './runtime-tool-dispatcher';

import type { GoalCheckCommand } from '../core/goal-check.types';
import type { FeatureHost } from './feature-host.types';
import type { GoalCheckResult } from './goal-mode-runner.types';

const COMMAND_TOOL_NAME = 'workspace.command';
const COMMAND_TARGET_ID = 'target:workspace';

const commandOutputSchema = z.object({
  exitCode: z.number().nullable(),
  stdout: z.string().default(''),
  stderr: z.string().default(''),
});

/**
 * Runs one of the user's checks the way the agent's own commands run.
 *
 * It goes through the ordinary tool dispatcher, so the policy decides, the
 * approval card is shown when the mode asks, the user's hooks run, and the
 * output comes back redacted. Goal mode adds no way around any of that.
 */
export async function runGoalCheck(
  host: Pick<FeatureHost, 'studio' | 'workspaceScope'>,
  command: GoalCheckCommand,
  signal: AbortSignal,
): Promise<GoalCheckResult> {
  const { studio } = host;
  const cwdRootKey = host.workspaceScope.snapshot().selectedFolderKey;
  const definition = studio.router.definitions().find(({ name }) => name === COMMAND_TOOL_NAME);
  if (cwdRootKey === undefined || definition === undefined) return { kind: 'refused' };
  const runId = `goal-check:${randomUUID()}`;
  const turnId = `turn:${randomUUID()}`;
  const epochs = { ...studio.epochs };
  const dispatcher = new RuntimeToolDispatcher({
    budget: GOAL_CHECK_BUDGET,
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
        executable: command.executable,
        arguments: [...command.arguments],
        cwdRootKey,
        cwd: '.',
        timeoutMs: GOAL_CHECK_TIMEOUT_MS,
        outputLimitBytes: GOAL_CHECK_OUTPUT_BYTES,
        expectedEffect: 'test',
      },
      targetId: COMMAND_TARGET_ID,
      epochs,
      idempotencyKey: `goal-check:${randomUUID()}`,
      requestedAt: new Date().toISOString(),
    },
    { action: 'final' },
    signal,
  );
  signal.throwIfAborted();
  if (result.status === 'denied') return { kind: 'refused' };
  const output = commandOutputSchema.safeParse(result.structured);
  if (result.status !== 'succeeded' || !output.success) {
    return { kind: 'failed', detail: result.error?.message ?? 'The command could not be run.' };
  }
  const { exitCode, stderr, stdout } = output.data;
  if (exitCode === 0) return { kind: 'passed' };
  const text = [stdout, stderr].filter((part) => part !== '').join('\n');
  const ending = exitCode === null ? 'No exit code.' : `Exit code ${String(exitCode)}.`;
  return { kind: 'failed', detail: `${ending}\n${text.slice(-GOAL_CHECK_DETAIL_CHARACTERS)}` };
}
