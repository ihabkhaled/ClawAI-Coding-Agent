import type { ModelCatalogEntry } from './model-catalog';

/**
 * The judge a Compare run names to the server, as `provider:model` of the model that runs.
 *
 * A catalog key is not that: an installed Ollama model is keyed `OLLAMA:<name>` but runs as
 * `local-ollama`, so sending the key asked the cloud connector for a model it does not have and
 * the verdict came back unavailable. No pick means the first selected model judges.
 * Undefined when the picked model is no longer in the catalog.
 */
export function compareJudgeReference(
  judgeModelKey: string | undefined,
  selectedModelKeys: readonly string[],
  catalog: readonly ModelCatalogEntry[],
): string | undefined {
  const key = judgeModelKey ?? selectedModelKeys[0];
  const model = catalog.find((entry) => entry.key === key);
  return model === undefined ? undefined : `${model.provider}:${model.model}`;
}
