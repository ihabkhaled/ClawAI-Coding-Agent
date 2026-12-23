import { describe, expect, it } from 'vitest';

import {
  createProviderCircuit,
  ProviderPausedError,
  withoutPausedProviders,
} from '../../src/core/provider-circuit';
import {
  PROVIDER_CIRCUIT_COOLDOWN_MS,
  PROVIDER_CIRCUIT_FAILURES,
  PROVIDER_CIRCUIT_WINDOW_MS,
} from '../../src/core/provider-circuit.constants';
import { PROVIDER_RETRY_WAITS_MS } from '../../src/core/provider-retry.constants';

function setup() {
  let time = 1_000;
  const circuit = createProviderCircuit(() => time);
  return {
    circuit,
    pass: (ms: number): void => {
      time += ms;
    },
    fail: (count: number, provider = 'OLLAMA'): void => {
      for (let index = 0; index < count; index += 1) circuit.recordFailure(provider);
    },
  };
}

describe('the provider circuit breaker', () => {
  it('pauses a provider after repeated failures, and not after one unlucky run', () => {
    const { circuit, fail } = setup();
    const oneRun = PROVIDER_RETRY_WAITS_MS.length + 1;

    fail(oneRun);
    expect(circuit.pausedForMs('OLLAMA')).toBe(0);

    fail(PROVIDER_CIRCUIT_FAILURES - oneRun);
    expect(circuit.pausedForMs('OLLAMA')).toBe(PROVIDER_CIRCUIT_COOLDOWN_MS);
  });

  it('keeps providers apart, whatever the case of the name', () => {
    const { circuit, fail } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES);

    expect(circuit.pausedForMs('ollama')).toBeGreaterThan(0);
    expect(circuit.pausedForMs('GEMINI')).toBe(0);
  });

  it('forgets failures outside the window, and all of them after a success', () => {
    const { circuit, fail, pass } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES - 1);
    pass(PROVIDER_CIRCUIT_WINDOW_MS);
    fail(1);
    expect(circuit.pausedForMs('OLLAMA')).toBe(0);

    fail(PROVIDER_CIRCUIT_FAILURES - 2);
    circuit.recordSuccess('OLLAMA');
    fail(1);
    expect(circuit.pausedForMs('OLLAMA')).toBe(0);
  });

  it('is not extended by a run that was already going when the pause began', () => {
    const { circuit, fail, pass } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES);
    pass(60_000);
    fail(1);

    expect(circuit.pausedForMs('OLLAMA')).toBe(PROVIDER_CIRCUIT_COOLDOWN_MS - 60_000);
  });

  it('allows a try after the pause, and one failure pauses the provider again', () => {
    const { circuit, fail, pass } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES);
    pass(PROVIDER_CIRCUIT_COOLDOWN_MS);
    expect(circuit.pausedForMs('OLLAMA')).toBe(0);

    fail(1);
    expect(circuit.pausedForMs('OLLAMA')).toBe(PROVIDER_CIRCUIT_COOLDOWN_MS);
  });

  it('treats a pause that ended long ago as over', () => {
    const { circuit, fail, pass } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES);
    pass(PROVIDER_CIRCUIT_COOLDOWN_MS + PROVIDER_CIRCUIT_WINDOW_MS);
    fail(1);

    expect(circuit.pausedForMs('OLLAMA')).toBe(0);
  });

  it('never pauses an unknown provider', () => {
    const circuit = createProviderCircuit(() => 0);
    for (let index = 0; index < 20; index += 1) circuit.recordFailure(undefined);
    circuit.recordSuccess(undefined);

    expect(circuit.pausedForMs(undefined)).toBe(0);
  });

  it('leaves out only the models on a paused provider, in order', () => {
    const { circuit, fail } = setup();
    fail(PROVIDER_CIRCUIT_FAILURES);
    const models = [{ provider: 'OLLAMA' }, { provider: 'GEMINI' }, { provider: undefined }];

    expect(withoutPausedProviders(models, circuit)).toEqual([models[1], models[2]]);
  });

  it('says which provider is paused and for how long', () => {
    expect(new ProviderPausedError('OLLAMA', 90_500).message).toContain(
      'OLLAMA has failed several times in a row and is paused for now. Try again in about 91 seconds',
    );
  });
});
