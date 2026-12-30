import { describe, expect, it } from 'vitest';

import { runDefinitions } from '../../src/core/runtime/runtime-read-only';
import { webResearchToolDefinition } from '../../src/core/web-research-operations';

const operations = (webMode?: 'NONE' | 'AUTO' | 'SEARCH', readOnly = false) =>
  runDefinitions([webResearchToolDefinition], { webMode, readOnly }).flatMap(
    (definition) => definition.operations,
  );

describe('the web tool of a run', () => {
  it('is offered whole when nothing was chosen or the choice is Automatic', () => {
    expect(operations()).toEqual(webResearchToolDefinition.operations);
    expect(operations('AUTO')).toEqual(webResearchToolDefinition.operations);
  });

  it('is removed by Off and narrowed by Search', () => {
    expect(operations('NONE')).toEqual([]);
    expect(operations('SEARCH')).toEqual(['search']);
  });

  it('never reaches a read-only run', () => {
    expect(operations('AUTO', true)).toEqual([]);
  });
});
