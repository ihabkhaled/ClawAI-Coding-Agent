import { z } from 'zod';

import { COMMAND_YIELD_AFTER_MS_MAX, COMMAND_YIELD_AFTER_MS_MIN } from './command-yield.constants';
import { isSafeRelativeWorkspacePath } from './workspace-path-policy';

import type { CommandSandboxReport } from './command-sandbox.types';

const safeEnvironmentKey =
  /^(?!.*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTH))[A-Z_][A-Z0-9_]{0,99}$/iu;
export const COMMAND_EXPECTED_EFFECTS = [
  'read',
  'build',
  'test',
  'local-mutation',
  'network',
  'install',
] as const;

export const commandSpecSchema = z
  .object({
    executable: z.string().trim().min(1).max(4_096),
    arguments: z.array(z.string().max(32_768)).max(1_000).default([]),
    cwdRootKey: z.string().min(1).max(100),
    cwd: z
      .string()
      .min(1)
      .max(4_096)
      .refine((value) => value === '.' || isSafeRelativeWorkspacePath(value))
      .default('.'),
    environment: z.record(z.string().regex(safeEnvironmentKey), z.string().max(32_768)).default({}),
    timeoutMs: z.number().int().min(100).max(7_200_000),
    outputLimitBytes: z.number().int().min(1_024).max(16_777_216),
    expectedEffect: z.enum(COMMAND_EXPECTED_EFFECTS),
    targetId: z.string().min(8).max(128),
    elevation: z.boolean().default(false),
    /**
     * Hand the command to the process supervisor and return a receipt at once
     * instead of waiting for it to exit. For servers and watchers, whose output
     * the caller then polls through `workspace.process` inspect.
     */
    background: z.boolean().optional(),
    /**
     * Wait this long for a foreground command, then hand it to the process
     * supervisor and return the output so far instead of blocking the turn.
     * Tool results are single-shot, so this is how a long build reports early.
     */
    yieldAfterMs: z
      .number()
      .int()
      .min(COMMAND_YIELD_AFTER_MS_MIN)
      .max(COMMAND_YIELD_AFTER_MS_MAX)
      .optional(),
    stdin: z.string().max(1_048_576).optional(),
    shell: z
      .object({
        dialect: z.enum(['pwsh', 'powershell', 'cmd', 'bash', 'sh', 'zsh']),
        command: z.string().min(1).max(131_072),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((specification, context) => {
    if (
      specification.shell !== undefined &&
      (specification.arguments.length > 0 ||
        specification.executable !== specification.shell.dialect)
    )
      context.addIssue({
        code: 'custom',
        message: 'Shell mode must use its declared dialect without argv',
      });
    if (specification.yieldAfterMs !== undefined && specification.background === true)
      context.addIssue({
        code: 'custom',
        message: 'yieldAfterMs applies to a foreground command; background already returns at once',
      });
    if (
      specification.yieldAfterMs !== undefined &&
      specification.yieldAfterMs >= specification.timeoutMs
    )
      context.addIssue({
        code: 'custom',
        message: 'yieldAfterMs must be shorter than timeoutMs',
      });
  });

export type CommandSpec = z.infer<typeof commandSpecSchema>;

export interface CommandResult {
  readonly executablePath: string;
  readonly executableHash: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly timedOut: boolean;
  /** How long the runner waited before stopping a timed-out command. */
  readonly timedOutAfterMs?: number;
  readonly cancelled: boolean;
  readonly truncated: boolean;
  /** Whether the process had to be killed rather than asked to stop. */
  readonly forciblyTerminated: boolean;
  /** How the command was confined; absent only when no sandbox layer was consulted. */
  readonly sandbox?: CommandSandboxReport;
}

export const commandRecipeSchema = z
  .object({
    recipeId: z.string().min(3).max(200),
    prerequisites: z.array(z.string().min(1).max(200)).max(100),
    variants: z
      .object({
        windows: commandSpecSchema.optional(),
        macos: commandSpecSchema.optional(),
        linux: commandSpecSchema.optional(),
      })
      .strict(),
  })
  .strict();
