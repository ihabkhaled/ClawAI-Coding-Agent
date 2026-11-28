import { describe, expect, it, vi } from 'vitest';

import { steerRuntime } from '../../src/services/runtime-studio-helpers';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import type { RuntimeRunService } from '../../src/services/runtime-run-service';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

const runId = 'run:steering-0001';
const epochs: ToolInvocation['epochs'] = { account: 1, workspace: 1, target: 1, policy: 1 };

/** The backend's rule (RUNTIME_V2_STEERING_SCRIPT): only the next number is accepted. */
class FakeSteeringBackend {
  readonly accepted: { sequence: number; message: string }[] = [];
  failNext = false;

  readonly transport = {
    steer: async (_run: string, body: { sequence: number; message: string }): Promise<void> => {
      await Promise.resolve();
      if (this.failNext) {
        this.failNext = false;
        throw new Error('network');
      }
      if (body.sequence !== this.accepted.length) throw new Error('STEERING_GAP');
      this.accepted.push({ sequence: body.sequence, message: body.message });
    },
  } as unknown as BackendRuntimeTransport;
}

/** The run service's ledger never receives backend events, so its count stays at 0. */
const run = (): RuntimeRunService =>
  ({
    snapshot: { runs: { [runId]: { steeringNextSequence: 0 } } },
  }) as unknown as RuntimeRunService;

const steer = (backend: FakeSteeringBackend, runtime: RuntimeRunService, message: string) =>
  steerRuntime(backend.transport, runtime, runId, epochs, message);

describe('steering a run', () => {
  it('accepts a second and a third message in one run', async () => {
    const backend = new FakeSteeringBackend();
    const runtime = run();
    await steer(backend, runtime, 'first');
    await steer(backend, runtime, 'second');
    await steer(backend, runtime, 'third');
    expect(backend.accepted.map(({ sequence }) => sequence)).toEqual([0, 1, 2]);
  });

  it('keeps two messages sent at once in order', async () => {
    const backend = new FakeSteeringBackend();
    const runtime = run();
    await Promise.all([steer(backend, runtime, 'a'), steer(backend, runtime, 'b')]);
    expect(backend.accepted).toEqual([
      { sequence: 0, message: 'a' },
      { sequence: 1, message: 'b' },
    ]);
  });

  it('reuses the number of a message that did not arrive, and sends the later ones', async () => {
    const backend = new FakeSteeringBackend();
    const runtime = run();
    await steer(backend, runtime, 'first');
    backend.failNext = true;
    const lost = steer(backend, runtime, 'lost');
    const after = steer(backend, runtime, 'after');
    await expect(lost).rejects.toThrow('network');
    await after;
    expect(backend.accepted.map(({ message }) => message)).toEqual(['first', 'after']);
  });

  it('starts again at zero for another run', async () => {
    const backend = new FakeSteeringBackend();
    await steer(backend, run(), 'old run');
    const second = new FakeSteeringBackend();
    await steer(second, run(), 'new run');
    expect(second.accepted).toEqual([{ sequence: 0, message: 'new run' }]);
  });

  it('refuses when no run is active', async () => {
    const backend = new FakeSteeringBackend();
    await expect(
      steerRuntime(backend.transport, undefined, undefined, epochs, 'x'),
    ).rejects.toThrow('No Runtime V2 run is active');
  });
});
