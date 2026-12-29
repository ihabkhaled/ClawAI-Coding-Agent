import { randomUUID } from 'node:crypto';

const ids = new WeakMap<object, string>();

/**
 * The host's own id for one applied transaction, the same for every listener of
 * it. The transaction id is chosen by the model and may repeat, so a row's
 * "Open diff" and "Revert" never travel under that.
 */
export function appliedEditId(applied: object): string {
  const id = ids.get(applied) ?? randomUUID();
  ids.set(applied, id);
  return id;
}
