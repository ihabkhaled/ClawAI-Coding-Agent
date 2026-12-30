import {
  RETIRED_MODEL_CLOUD_SUFFIXES,
  RETIRED_MODEL_PROVIDERS,
  RETIRED_MODELS,
} from './retired-models.constants';

/**
 * The model that takes a retired pick's place, as a catalog key (`PROVIDER:model`); undefined when the
 * pick is not retired yet, or belongs to a provider whose retirements this table does not list.
 */
export function successorModelKey(key: string, nowMs: number = Date.now()): string | undefined {
  const separator = key.indexOf(':');
  const provider = key.slice(0, separator);
  if (separator < 0 || !RETIRED_MODEL_PROVIDERS.includes(provider)) return undefined;
  const model = key.slice(separator + 1);
  const suffix = RETIRED_MODEL_CLOUD_SUFFIXES.find((candidate) => model.endsWith(candidate)) ?? '';
  const retirement = RETIRED_MODELS.get(model.slice(0, model.length - suffix.length));
  if (retirement === undefined || nowMs < retirement.retiresAtMs) return undefined;
  return `${provider}:${retirement.successor}${suffix}`;
}
