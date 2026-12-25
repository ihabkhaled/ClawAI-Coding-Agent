import { describe, expect, it } from 'vitest';

import { modelCatalogClient, type Requester } from '../../src/backend/model-catalog-client';

import type { z } from 'zod';

/** The server's route: at most 200 a page. */
function server(total: number) {
  const paths: string[] = [];
  const request: Requester = async <T>(path: string, schema: z.ZodType<T>) => {
    paths.push(path);
    const query = new URL(path, 'http://x').searchParams;
    const limit = Number(query.get('limit'));
    const page = Number(query.get('page') ?? '1');
    expect(limit).toBeLessThanOrEqual(200);
    const data = Array.from(
      { length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) },
      (_value, index) => {
        const id = `model-${String((page - 1) * limit + index)}`;
        const flags = { isLocal: false, isExecutionCapable: true, lifecycle: 'ACTIVE' };
        return { id, provider: 'OLLAMA', modelKey: id, displayName: id, ...flags };
      },
    );
    return schema.parse({
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  };
  return { paths, request };
}

describe('the router catalog', () => {
  it('reads every page of a list longer than one', async () => {
    const { paths, request } = server(450);

    const models = await modelCatalogClient.routerModels(request);

    expect(models).toHaveLength(450);
    expect(models.at(-1)?.id).toBe('model-449');
    expect(paths).toHaveLength(3);
    for (const path of paths) expect(path).toContain('isExecutionCapable=true');
  });

  it('asks once when one page holds everything, or nothing is there', async () => {
    for (const total of [0, 12]) {
      const { paths, request } = server(total);

      expect(await modelCatalogClient.routerModels(request)).toHaveLength(total);
      expect(paths).toHaveLength(1);
    }
  });

  it('stops at its bound however many pages the server claims', async () => {
    const { paths, request } = server(1_000_000);

    expect(await modelCatalogClient.routerModels(request)).toHaveLength(5_000);
    expect(paths).toHaveLength(25);
  });
});
