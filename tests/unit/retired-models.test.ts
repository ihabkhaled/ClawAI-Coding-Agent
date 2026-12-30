import { describe, expect, it } from 'vitest';

import { successorModelKey } from '../../src/core/retired-models';

const BEFORE = Date.parse('2027-01-06T23:00:00-08:00');
const AFTER = Date.parse('2027-01-07T00:00:00-08:00');

describe('successorModelKey', () => {
  it('moves a retired pick on the date its provider gave, not before', () => {
    expect(successorModelKey('OLLAMA:glm-5.2', BEFORE)).toBeUndefined();
    expect(successorModelKey('OLLAMA:glm-5.2', AFTER)).toBe('OLLAMA:glm-5.4');
    expect(successorModelKey('OLLAMA:deepseek-v4-pro:0813', AFTER)).toBe(
      'OLLAMA:deepseek-v4.1-flash',
    );
    expect(successorModelKey('OLLAMA_CLOUD:muse-spark-open:cloud', AFTER)).toBe(
      'OLLAMA_CLOUD:glm-5.4:cloud',
    );
  });

  it('leaves other providers, live models and malformed keys alone', () => {
    expect(successorModelKey('OPENROUTER:glm-5.2', AFTER)).toBeUndefined();
    expect(successorModelKey('OLLAMA:glm-5.4', AFTER)).toBeUndefined();
    expect(successorModelKey('glm-5.2', AFTER)).toBeUndefined();
    expect(successorModelKey('', AFTER)).toBeUndefined();
  });
});
