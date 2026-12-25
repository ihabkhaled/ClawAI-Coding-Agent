import { z } from 'zod';

import {
  connectorModelSchema,
  localFrontierListSchema,
  localOllamaModelSchema,
  paginatedSchema,
  routerModelSchema,
  type ConnectorModel,
  type LocalFrontierModel,
  type LocalOllamaModel,
  type RouterModel,
} from './contracts';

export type Requester = <T>(path: string, schema: z.ZodType<T>) => Promise<T>;

/** The most one page of the route gives. */
const ROUTER_CATALOG_PAGE = 200; // invariant(protocol): the server's own page limit
/** 5000 models: far past any real catalog, so a wrong answer cannot loop for ever. */
const ROUTER_CATALOG_MAX_PAGES = 25; // invariant(safety): bounds the paging loop

/**
 * The four catalogs a model picker is assembled from.
 *
 * Grouped out of `BackendClient` because they are the one set of endpoints that
 * answer the same question from four sources, and because that class sits on a
 * 500-line ceiling. Each keeps its own query string: the limits and filters are
 * not interchangeable, and `isExecutionCapable=true` in particular is what stops
 * the router offering a model that cannot run a tool.
 */
export const modelCatalogClient = {
  async routerModels(request: Requester): Promise<RouterModel[]> {
    const models: RouterModel[] = [];
    let pages = 1;
    for (let page = 1; page <= Math.min(pages, ROUTER_CATALOG_MAX_PAGES); page += 1) {
      const result = await request(
        `/routing/models?limit=${String(ROUTER_CATALOG_PAGE)}&page=${String(page)}&isExecutionCapable=true`,
        paginatedSchema(routerModelSchema),
      );
      models.push(...result.data);
      pages = result.meta.totalPages;
    }
    return models;
  },

  async connectorModels(request: Requester): Promise<ConnectorModel[]> {
    return request('/connectors/available-models', z.array(connectorModelSchema));
  },

  async localOllamaModels(request: Requester): Promise<LocalOllamaModel[]> {
    const result = await request(
      '/ollama/models?limit=100&runtime=OLLAMA&isInstalled=true',
      paginatedSchema(localOllamaModelSchema),
    );
    return result.data;
  },

  async localFrontierModels(request: Requester): Promise<LocalFrontierModel[]> {
    const result = await request('/llamacpp/catalog?limit=100', localFrontierListSchema);
    return result.data;
  },
};
