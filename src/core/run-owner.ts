import { AsyncLocalStorage } from 'node:async_hooks';

const owner = new AsyncLocalStorage<string>();

/** Runs `work` as one panel request's, so what it asks or changes can be traced back to it. */
export function runAsOwner<T>(requestId: string, work: () => T): T {
  return owner.run(requestId, work);
}

/** The request the current work belongs to; undefined outside a run. */
export function currentRunOwner(): string | undefined {
  return owner.getStore();
}
