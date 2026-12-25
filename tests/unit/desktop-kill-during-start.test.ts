import { beforeEach, describe, expect, it, vi } from 'vitest';

const runner = vi.hoisted(() => ({ runCommandSpec: vi.fn() }));
vi.mock('../../src/infrastructure/bounded-command-runner', () => runner);

import { ContainerEngineService } from '../../src/services/container-engine-service';

import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';

const CONTAINER_ID = 'b'.repeat(64);
const running = new Set<string>();
let stopKey = new AbortController();
let pressDuring = '';

/**
 * The engine as it behaves: it creates the container, then answers. A client that is aborted
 * while it waits is killed and never learns the id, but the container stays.
 */
runner.runCommandSpec.mockImplementation(
  (spec: { arguments: string[] }, _cwd: string, signal?: AbortSignal) => {
    const [verb = ''] = spec.arguments;
    const killed = (): boolean => signal?.aborted === true;
    if (killed()) return Promise.reject(new Error('Command cancelled'));
    if (verb === 'run') running.add(CONTAINER_ID);
    if (verb === 'rm') running.delete(spec.arguments.at(-1) ?? '');
    if (verb === pressDuring) stopKey.abort();
    if (killed()) return Promise.reject(new Error('Command cancelled'));
    const stdout = verb === 'run' ? `${CONTAINER_ID}\n` : '{}';
    return Promise.resolve({ exitCode: 0, stderr: '', stdout });
  },
);

const service = (): ContainerEngineService =>
  new ContainerEngineService(
    undefined as unknown as VscodeFileTransactionAdapter,
    () => 'me',
    () => 'session-1',
    () => 'workspace-1',
  );

describe('case 55: the stop key pressed while the desktop is still starting', () => {
  beforeEach(() => {
    running.clear();
    stopKey = new AbortController();
  });

  it.each(['run', 'inspect'])('leaves no container when pressed during docker %s', async (verb) => {
    pressDuring = verb;

    await expect(
      service().runDesktop('clawai-desktop-1', `sha256:${'a'.repeat(64)}`, '.', stopKey.signal),
    ).rejects.toThrow();
    expect([...running]).toEqual([]);
  });
});
