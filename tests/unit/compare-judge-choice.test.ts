import { describe, expect, it } from 'vitest';

import { compareJudgeReference } from '../../src/core/compare-judge-choice';
import { buildModelCatalog } from '../../src/core/model-catalog';

const catalog = buildModelCatalog(
  [],
  [],
  [
    { id: '1', name: 'gemma3', tag: '4b', isInstalled: true, family: 'gemma' },
    { id: '2', name: 'qwen', tag: 'latest', isInstalled: true, family: 'qwen' },
  ],
);

describe('compare judge choice', () => {
  it('names the model that runs, not its catalog key, for a local model', () => {
    expect(compareJudgeReference(undefined, ['OLLAMA:gemma3:4b'], catalog)).toBe(
      'local-ollama:gemma3:4b',
    );
  });

  it('uses the picked judge over the first selected model', () => {
    expect(compareJudgeReference('OLLAMA:qwen', ['OLLAMA:gemma3:4b'], catalog)).toBe(
      'local-ollama:qwen',
    );
  });

  it('is undefined when the pick left the catalog, so nothing else judges in its place', () => {
    expect(compareJudgeReference('OPENAI:gone', ['OLLAMA:qwen'], catalog)).toBeUndefined();
  });
});
