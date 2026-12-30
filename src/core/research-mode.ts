export const RESEARCH_MODES = ['NONE', 'AUTO', 'SEARCH', 'SEARCH_FETCH', 'SEARCH_EXTRACT'] as const;

export type ResearchMode = (typeof RESEARCH_MODES)[number];

/**
 * Which `workspace.web` operations each mode offers the model. `AUTO` offers all
 * of them: the agent decides when to use one, under the approvals already in force.
 */
export const RESEARCH_MODE_WEB_OPERATIONS: Readonly<Record<ResearchMode, readonly string[]>> = {
  NONE: [],
  AUTO: ['search', 'fetch', 'crawl', 'extract'],
  SEARCH: ['search'],
  SEARCH_FETCH: ['search', 'fetch', 'crawl'],
  SEARCH_EXTRACT: ['search', 'fetch', 'crawl', 'extract'],
};
