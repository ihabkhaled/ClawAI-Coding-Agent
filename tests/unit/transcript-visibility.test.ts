import { describe, expect, it } from 'vitest';

import { transcriptVisible } from '../../src/core/transcript-visibility';

describe('transcript rows', () => {
  it('drops only the rows marked transcriptHidden true', () => {
    const rows = [
      { id: 'a' },
      { id: 'b', metadata: null },
      { id: 'c', metadata: { transcriptHidden: true } },
      { id: 'd', metadata: { transcriptHidden: false } },
    ];
    expect(transcriptVisible(rows).map(({ id }) => id)).toEqual(['a', 'b', 'd']);
  });
});
