import { describe, expect, it, vi } from 'vitest';

const showWarningMessage = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('vscode', () => ({
  l10n: { t: (message: string, value?: string) => message.replace('{0}', value ?? '') },
  window: { showWarningMessage },
}));

import { BackendRequestError } from '../../src/backend/backend-errors';
import { showOutdatedServerNotice } from '../../src/services/outdated-server-notice';
import { RuntimeProtocolService } from '../../src/services/runtime-protocol-service';

const current = {
  versions: ['2.0', '1.0'],
  preferred: '2.0',
  transports: ['sse'],
  features: { capabilityManifest: true, orderedRunEvents: true, toolExecution: true },
  limits: { maxEventBytes: 1_048_576, maxActiveRuns: 8 },
};
const old = { ...current, versions: ['1.0'], preferred: '1.0' };

function service(...answers: (typeof current | Error)[]) {
  const notice = vi.fn();
  let index = 0;
  const backend = {
    getRuntimeProtocol: async () => {
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      if (answer === undefined || answer instanceof Error) throw answer ?? new Error('no answer');
      return answer;
    },
  };
  return { notice, protocol: new RuntimeProtocolService(() => backend, notice) };
}

describe('the "update your server" notice', () => {
  it.each([
    ['only speaks 1.0', old],
    ['cannot stream', { ...current, transports: ['poll'] }],
    ['cannot run tools', { ...current, features: { ...current.features, toolExecution: false } }],
    ['has no such route', new BackendRequestError('not found', 404, false)],
    ['answers something unreadable', new BackendRequestError('unreadable', 200, false)],
  ])('is shown for a server that %s, and the older path still works', async (_name, answer) => {
    const { notice, protocol } = service(answer);
    await expect(protocol.negotiate()).resolves.toMatchObject({ mode: 'legacy-v1' });
    expect(notice).toHaveBeenCalledOnce();
  });

  it.each([
    ['unreachable', new BackendRequestError('offline', 0, true)],
    ['failing', new BackendRequestError('oops', 503, true)],
    ['busy', new BackendRequestError('slow down', 429, true)],
  ])('is not shown for a server that is only %s', async (_name, answer) => {
    const { notice, protocol } = service(answer);
    await protocol.negotiate();
    expect(notice).not.toHaveBeenCalled();
  });

  it('is shown once, and again only after a current server answered', async () => {
    const { notice, protocol } = service(old, old, current, old);
    await protocol.negotiate();
    await protocol.negotiate();
    expect(notice).toHaveBeenCalledTimes(1);
    await protocol.negotiate();
    await protocol.negotiate();
    expect(notice).toHaveBeenCalledTimes(2);
  });

  it('informs without blocking anything', () => {
    showOutdatedServerNotice();
    expect(showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('is updated to version 1.332.9 or newer.'),
    );
  });
});
