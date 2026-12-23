import { beforeEach, describe, expect, it, vi } from 'vitest';

import { harness } from '../helpers/desktop-service-harness';

let h = harness();

beforeEach(() => {
  h = harness();
});

// E14: what the person is promised on the consent and stop texts, proven one by one.
describe('desktop control limits that the texts promise', () => {
  it('each new run asks again: a yes is for one run, never a standing permission', async () => {
    await h.call('windows', {}, 'run-1');
    await h.service.stop('user');
    await h.call('windows', {}, 'run-2');
    expect(h.approvals.consent).toHaveBeenCalledTimes(2);
    expect(h.containers.start).toHaveBeenCalledTimes(2);
  });

  it('a no on the second run leaves nothing started, whatever the first answer was', async () => {
    await h.call('windows', {}, 'run-1');
    await h.service.stop('user');
    h.approvals.consent.mockResolvedValueOnce(false);
    expect(await h.call('windows', {}, 'run-2')).toMatchObject({ code: 'CONSENT_REFUSED' });
    expect(h.containers.start).toHaveBeenCalledOnce();
  });

  it('Stop while the first question is open withdraws it and starts nothing', async () => {
    h.approvals.consent.mockImplementationOnce(
      (_request, signal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            resolve(true);
          });
        }),
    );
    const pending = h.call('windows');
    await vi.waitFor(() => {
      expect(h.approvals.consent).toHaveBeenCalledOnce();
    });
    await h.service.stop('user');
    expect(await pending).toMatchObject({ code: 'SESSION_ENDED' });
    expect(h.containers.start).not.toHaveBeenCalled();
  });

  it('payment and password screens are refused before any question, for every kind of input', async () => {
    const { frame } = await h.call('windows');
    const asked = h.approvals.action.mock.calls.length;
    for (const target of [
      { title: 'Checkout' },
      { title: 'Payment details' },
      { role: 'password text', name: 'Field' },
      { secure: true },
      { name: 'Card number' },
    ]) {
      h.world.target = { ...h.world.target, ...target };
      const result = await h.call('click', { frame, x: 10, y: 30 });
      expect(result).toMatchObject({ outcome: 'refused' });
      expect(['PAYMENT_TARGET', 'SECRET_FIELD']).toContain(result.code);
    }
    expect(h.approvals.action).toHaveBeenCalledTimes(asked);
    expect(h.acted()).toEqual(['windows']);
  });

  it('a secret typed anywhere is refused even into an ordinary field', async () => {
    await h.call('windows');
    for (const text of ['4111 1111 1111 1111', 'line one\nline two']) {
      expect(await h.call('type', { text })).toMatchObject({ outcome: 'refused' });
    }
    expect(h.acted()).toEqual(['windows']);
  });

  it('Stop cuts a command that is already on its way to the container', async () => {
    const { frame } = await h.call('windows');
    let release: (error: Error) => void = () => undefined;
    h.driver.request.mockImplementationOnce(async (operation: string, arguments_: unknown) => {
      h.sent.push({ operation, arguments_ });
      return h.world.target;
    });
    h.driver.request.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          release = (error) => {
            reject(error);
          };
        }),
    );
    h.driver.close.mockImplementation(() => {
      release(new Error('closed'));
    });
    const pending = h.call('click', { frame, x: 10, y: 30 });
    await vi.waitFor(() => {
      expect(h.driver.request).toHaveBeenCalledTimes(4);
    });
    await h.service.stop('user');
    expect(await pending).toMatchObject({ outcome: 'refused' });
    expect(h.service.state).toBe('idle');
    expect(await h.call('click', { frame, x: 10, y: 30 })).toMatchObject({
      code: 'SESSION_ENDED',
    });
  });

  it('Stop during the upload of a picture returns no picture', async () => {
    vi.mocked<(png: unknown, name: unknown, signal: AbortSignal) => Promise<string | undefined>>(
      h.upload,
    ).mockImplementationOnce(
      (_png, _name, signal) =>
        new Promise<string>((resolve) => {
          signal.addEventListener('abort', () => {
            resolve('late-file');
          });
        }),
    );
    const pending = h.call('screenshot', { maxEdge: 256 });
    await vi.waitFor(() => {
      expect(h.upload).toHaveBeenCalledOnce();
    });
    await h.service.stop('user');
    const result = await pending;
    expect(result.fileIds).toBeUndefined();
    expect(result).not.toMatchObject({ outcome: 'done' });
  });

  it('Stop returns even when the engine cannot remove the container', async () => {
    await h.call('windows');
    h.containers.discard.mockRejectedValueOnce(new Error('engine gone'));
    await expect(h.service.stop('user')).resolves.toBeUndefined();
    expect(h.driver.close).toHaveBeenCalledOnce();
    expect(h.service.state).toBe('idle');
  });
});
