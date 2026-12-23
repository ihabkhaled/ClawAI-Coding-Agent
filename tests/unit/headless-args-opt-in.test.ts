import { describe, expect, it } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { parseOrchestrateArgs } from '../../src/headless/orchestrate-args';

const parse = (...extra: string[]) =>
  parseHeadlessArgs(['-p', 'task', ...extra], {}, process.cwd());

function invocation(...extra: string[]) {
  const parsed = parse(...extra);
  if (parsed.kind !== 'run') throw new Error(JSON.stringify(parsed));
  return parsed.invocation;
}

describe('--ssh-read and --contract-checks', () => {
  it('are off by default, in every form of the default grant', () => {
    for (const extra of [[], ['--permission-mode', 'ask'], ['--http-allow-host', 'a.test']]) {
      const run = invocation(...extra);
      expect(run.sshRead).toBeUndefined();
      expect(run.contractChecks).toBeUndefined();
      expect(run.allowTools).not.toContain('ssh');
      expect(run.allowTools).not.toContain('contract');
    }
  });

  it('add their own category to the default grant', () => {
    const ssh = invocation('--ssh-read', '--permission-mode', 'ask');
    expect(ssh.sshRead).toBe(true);
    expect(ssh.allowTools).toContain('ssh');
    expect(ssh.allowTools).not.toContain('contract');
    const contract = invocation('--contract-checks', '--http-allow-host', 'localhost:3000');
    expect(contract.contractChecks).toBe(true);
    expect(contract.allowTools).toContain('contract');
    expect(contract.allowTools).not.toContain('ssh');
  });

  it('keep an explicit list exactly as given', () => {
    const run = invocation('--allow-tools', 'read,ssh', '--ssh-read', '--permission-mode', 'ask');
    expect(run.allowTools).toEqual(['read', 'ssh']);
  });

  it.each([
    [['--allow-tools', 'read,ssh'], '--ssh-read'],
    [['--allow-tools', 'read,contract'], '--contract-checks'],
    [['--allow-tools', 'read', '--ssh-read', '--permission-mode', 'ask'], 'needs ssh in'],
    [['--ssh-read'], '--permission-mode'],
    [['--contract-checks'], '--http-allow-host'],
  ])('refuse %j', (extra, expected) => {
    expect(parse(...extra)).toMatchObject({
      kind: 'usage',
      message: expect.stringContaining(expected) as string,
    });
  });

  it('are refused by orchestrate, which does not offer them', () => {
    const parsed = parseOrchestrateArgs(
      ['--plan', 'plan.json', '--allow-tools', 'read,ssh'],
      {},
      process.cwd(),
    );
    expect(parsed).toMatchObject({
      kind: 'usage',
      message: expect.stringContaining('not offered by orchestrate') as string,
    });
  });
});
