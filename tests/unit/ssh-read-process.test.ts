import { homedir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { inheritedEnvironment } from '../../src/core/inherited-environment';
import { trustedExecutable } from '../../src/infrastructure/spawn-from-path';
import { runSshProcess } from '../../src/infrastructure/ssh-read-process';

function findSsh(): string | undefined {
  try {
    return trustedExecutable('ssh', homedir(), inheritedEnvironment(process.env));
  } catch {
    return undefined;
  }
}

// `-V` makes the real ssh print its version and exit, with no network.
const ssh = findSsh();

describe.skipIf(ssh === undefined)('ssh process', () => {
  it('returns the exit code and output of ssh', async () => {
    const result = await runSshProcess(['-V'], undefined, []);
    expect(result).toMatchObject({ exitCode: 0, timedOut: false });
    expect(result.stderr).toMatch(/OpenSSH/u);
  });

  it('refuses a cancelled call and an ssh that lies in a workspace', async () => {
    await expect(runSshProcess(['-V'], AbortSignal.abort(), [])).rejects.toThrow(/cancelled/u);
    const folder = path.dirname(ssh ?? '');
    await expect(runSshProcess(['-V'], undefined, [folder])).rejects.toThrow(/workspace/u);
  });
});
