/** How often the account is read while a run with `--max-spend` lasts. */
export const SPEND_READ_INTERVAL_MS = 10_000;

/** A reading slower than this counts as failed. */
export const SPEND_READ_TIMEOUT_MS = 20_000;

/** Failed readings in a row after which the spend counts as unknown and the run stops. */
export const SPEND_MAX_FAILED_READS = 3;

/** A limit above this is a typo, not a budget. */
export const SPEND_MAX_USD = 100_000;

/** Statuses that mean this server or account has no credit wallet. */
export const NO_WALLET_STATUSES: readonly number[] = [403, 404];

/** The model list with its published prices, the same one the model picker shows. */
export const SPEND_MODELS_PATH = '/connectors/available-models';

/** Every listed text price; the dearest one is used, so an estimate is never low. */
export const SPEND_PRICE_FIELDS = [
  'inputUsdPerMillion',
  'outputUsdPerMillion',
  'longContextInputUsdPerMillion',
  'longContextOutputUsdPerMillion',
] as const;
