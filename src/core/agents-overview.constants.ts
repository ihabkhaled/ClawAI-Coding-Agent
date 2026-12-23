import type { AgentOverviewKind } from './agents-overview.types';

/** The contributed view this list renders in. */
export const AGENTS_OVERVIEW_VIEW_ID = 'clawAI.agentsOverview';

/** How much of a source's text is read, then shown, as a row title. */
export const AGENT_OVERVIEW_TITLE_READ = 2_000;
export const AGENT_OVERVIEW_TITLE_LENGTH = 120;

/** Stable, non-translated id for each kind's row icon; the label is translated separately. */
export const AGENT_OVERVIEW_KIND_ICONS: Readonly<Record<AgentOverviewKind, string>> = {
  chat: 'comment-discussion',
  'sub-agent': 'organization',
  'background-process': 'terminal',
  'scheduled-run': 'watch',
};

/**
 * Worst-first order for the four kinds, used only to break ties when two rows
 * are otherwise equally urgent. Owner confirmation on grouping/sorting is
 * still open (item 11's third open question); this is a reasonable default,
 * not a decision.
 */
export const AGENT_OVERVIEW_KIND_ORDER: readonly AgentOverviewKind[] = [
  'chat',
  'sub-agent',
  'background-process',
  'scheduled-run',
];
