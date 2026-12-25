import { splitModelReference } from '../core/runner-prompt-policy';
import { adoptRefreshableSession } from '../sdk/session-credentials';

import { HeadlessTransport } from './headless-transport';
import { SPEND_MODELS_PATH, SPEND_PRICE_FIELDS } from './spend-guard.constants';

import type { AgentAuth } from '../sdk/create-agent.types';
import type { SpendModelChoice } from './spend-guard.types';

type CatalogRow = Readonly<Record<string, unknown>>;

function rowsOf(body: unknown): readonly CatalogRow[] {
  if (!Array.isArray(body)) return [];
  return body.filter((row): row is CatalogRow => typeof row === 'object' && row !== null);
}

function isModel(row: CatalogRow, choice: SpendModelChoice): boolean {
  const split = splitModelReference(choice.model);
  const provider = String(row.provider).toUpperCase();
  const named = choice.provider?.toUpperCase();
  if (row.modelKey === choice.model) return named === undefined || named === provider;
  return row.modelKey === split.model && provider === split.provider;
}

function dearestPrice(row: CatalogRow): number {
  return Math.max(0, ...SPEND_PRICE_FIELDS.map((field) => Number(row[field]) || 0));
}

/**
 * The dearest listed price of any model the run may use, in dollars per million
 * tokens, which is also micro-USD per token. `undefined` when no model is named
 * or one of them has no listed price: a price is never guessed.
 */
export function tokenRateFrom(
  body: unknown,
  choices: readonly SpendModelChoice[],
): number | undefined {
  const rows = rowsOf(body);
  const rates = choices.map((choice) =>
    Math.max(0, ...rows.filter((row) => isModel(row, choice)).map((row) => dearestPrice(row))),
  );
  return rates.length === 0 || rates.includes(0) ? undefined : Math.max(...rates);
}

/** Reads the model list the account sees; a failed read is an unknown price. */
export function accountTokenRateReader(
  backendUrl: string,
  auth: AgentAuth,
): (choices: readonly SpendModelChoice[]) => Promise<number | undefined> {
  const transport = new HeadlessTransport(backendUrl);
  return async (choices) => {
    if (choices.length === 0) return undefined;
    try {
      adoptRefreshableSession(transport, auth);
      const token = 'token' in auth ? auth.token : await transport.signIn(auth);
      return tokenRateFrom(await transport.accountRead(token, SPEND_MODELS_PATH), choices);
    } catch {
      return undefined;
    }
  };
}
