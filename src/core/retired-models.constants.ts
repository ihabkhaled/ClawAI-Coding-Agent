/**
 * Ollama Cloud models their provider retires, by the date it gave, and what a stored pick moves to.
 * The same table as the web app's chat service.
 */
export const RETIRED_MODEL_PROVIDERS: readonly string[] = ['OLLAMA', 'OLLAMA_CLOUD'];

/** Suffixes the provider puts on the same model when it serves it from its cloud. */
export const RETIRED_MODEL_CLOUD_SUFFIXES: readonly string[] = [':cloud', '-cloud'];

const JANUARY_2027 = Date.parse('2027-01-07T00:00:00-08:00');
const SEPTEMBER_2026 = Date.parse('2026-09-25T00:00:00Z');

export const RETIRED_MODELS: ReadonlyMap<string, { successor: string; retiresAtMs: number }> =
  new Map(
    [
      ['glm-5.2', 'glm-5.4', JANUARY_2027],
      ['kimi-k2.7-code', 'glm-5.4', JANUARY_2027],
      ['kimi-k2.6', 'glm-5.4', JANUARY_2027],
      ['muse-spark-open', 'glm-5.4', JANUARY_2027],
      ['deepseek-v4-pro', 'deepseek-v4.1-flash', JANUARY_2027],
      ['deepseek-v4-pro:0813', 'deepseek-v4.1-flash', JANUARY_2027],
      ['deepseek-v4-pro:preview', 'deepseek-v4.1-flash', JANUARY_2027],
      ['deepseek-v4-flash', 'deepseek-v4.1-flash', SEPTEMBER_2026],
      ['deepseek-v4-flash:0731', 'deepseek-v4.1-flash', SEPTEMBER_2026],
      ['deepseek-v4-flash:preview', 'deepseek-v4.1-flash', SEPTEMBER_2026],
      ['qwen3.5:397b', 'glm-5.3', SEPTEMBER_2026],
      ['glm-5.1', 'glm-5.4', SEPTEMBER_2026],
      ['minimax-m2.7', 'minimax-m3', SEPTEMBER_2026],
      ['mistral-large-3:675b', 'mistral-large-4', SEPTEMBER_2026],
      ['nemotron-3-nano:30b', 'nemotron-3.5-super', SEPTEMBER_2026],
    ].map(([model, successor, retiresAtMs]) => [
      model as string,
      { successor: successor as string, retiresAtMs: retiresAtMs as number },
    ]),
  );
