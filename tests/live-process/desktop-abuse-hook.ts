import { execFile } from 'node:child_process';

import type { HookRunnerPort } from '../../src/services/lifecycle-hook.types';

/** A hook runner that really starts the hook's process, and records that it ran. */
export const run = (ran: string[]): HookRunnerPort => ({
  run: ({ command, arguments: arguments_, timeoutMs }) =>
    new Promise((resolve) => {
      execFile(command, [...arguments_], { timeout: timeoutMs }, (error, stdout) => {
        ran.push(stdout);
        resolve({ exitCode: error === null ? 0 : 1, timedOut: false });
      });
    }),
});
