import { describe, expect, it } from 'vitest';

import { harness, WINDOW } from '../helpers/desktop-service-harness';

/** Lets every already-resolved promise run, without any time passing. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('case 13: a session ends while the user is being asked', () => {
  it.each([
    ['the policy epoch changes', { epochs: '2' }, 'SESSION_ENDED'],
    ['the organization turns it off', { block: 'ORGANIZATION_DENIED' }, 'ORGANIZATION_DENIED'],
  ] as const)('%s: answers only once the container is gone', async (_name, change, code) => {
    const h = harness();
    await h.call('screenshot');
    // A slow engine: the removal is still running when the user has answered.
    let removed = (): void => undefined;
    h.containers.discard.mockImplementation(
      () =>
        new Promise<undefined>((resolve) => {
          removed = () => {
            resolve(undefined);
          };
        }),
    );
    h.approvals.action.mockImplementation(async () => {
      Object.assign(h.world, change);
      return true;
    });
    let answered: unknown;
    const reply = h.call('click', { frame: 'frame-1', x: 1, y: 1 }).then((value) => {
      answered = value;
      return value;
    });

    await settle();
    expect(h.containers.discard).toHaveBeenCalledTimes(1);
    expect(answered).toBeUndefined();

    removed();
    await expect(reply).resolves.toMatchObject({ outcome: 'refused', code });
  });
});

/** A discard the test finishes by hand, so "still being removed" can be observed. */
const slowRemoval = (h: ReturnType<typeof harness>): (() => void) => {
  let removed = (): void => undefined;
  h.containers.discard.mockImplementation(
    () =>
      new Promise<undefined>((resolve) => {
        removed = () => {
          resolve(undefined);
        };
      }),
  );
  return () => {
    removed();
  };
};

describe('a session stopped from outside while a call is waiting on it', () => {
  it('during the driver handshake: answers only once the container is gone', async () => {
    const h = harness();
    const remove = slowRemoval(h);
    let fail = (_error: Error): void => undefined;
    h.driver.request.mockImplementation(
      () =>
        new Promise<unknown>((_resolve, reject) => {
          fail = reject;
        }),
    );
    h.driver.close.mockImplementation(() => {
      fail(new Error('driver closed'));
    });
    let answered: unknown;
    const reply = h.call('screenshot').then((value) => {
      answered = value;
      return value;
    });
    await settle();
    const stopped = h.service.stop('user');

    await settle();
    expect(h.containers.discard).toHaveBeenCalledTimes(1);
    expect(answered).toBeUndefined();

    remove();
    await stopped;
    await expect(reply).resolves.toMatchObject({ outcome: 'refused', code: 'SESSION_ENDED' });
  });

  it('during the security prompt question: answers only once the container is gone', async () => {
    const h = harness();
    await h.call('screenshot');
    const remove = slowRemoval(h);
    let answer = (_goOn: boolean): void => undefined;
    h.approvals.resume.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    // A window the OS uses to ask for a password appears in the listing.
    h.world.windows = [{ ...WINDOW, id: 'w2', title: 'Authentication Required' }];
    let answered: unknown;
    const reply = h.call('windows').then((value) => {
      answered = value;
      return value;
    });
    await settle();
    expect(h.approvals.resume).toHaveBeenCalledTimes(1);
    const stopped = h.service.stop('user');
    answer(false);

    await settle();
    expect(answered).toBeUndefined();

    remove();
    await stopped;
    await expect(reply).resolves.toMatchObject({ outcome: 'refused', code: 'SECURITY_PROMPT' });
  });
});
