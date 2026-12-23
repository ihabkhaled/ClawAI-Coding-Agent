import type { PlatformCategory } from '../platform-catalog.types';

/** What a recipe needs a platform for; mapped to catalogue rows by `WORKFLOW_GROUPS`. */
export type WorkflowPlatformGroup =
  | 'tickets'
  | 'pages'
  | 'meetings'
  | 'sheets'
  | 'code-hosting'
  | 'pipelines'
  | 'design'
  | 'diagrams'
  | 'errors'
  | 'database'
  | 'security'
  | 'testing'
  | 'messages';

export interface WorkflowGroupRule {
  /** Catalogue ids shown first, in this order. An id the catalogue does not hold is not offered. */
  readonly ids: readonly string[];
  /** Categories in which every platform qualifies. */
  readonly categories: readonly PlatformCategory[];
}

export type WorkflowRecipeId =
  | 'ticket-to-code'
  | 'ticket-to-plan'
  | 'change-to-ticket'
  | 'spec-to-backlog'
  | 'spec-check'
  | 'release-notes-page'
  | 'architecture-page'
  | 'refresh-page'
  | 'design-to-component'
  | 'component-to-design-notes'
  | 'design-check'
  | 'error-to-fix'
  | 'error-to-ticket'
  | 'incident-timeline'
  | 'pipeline-to-fix'
  | 'review-comments-to-fixes'
  | 'sheet-to-seed-data'
  | 'test-cases-to-tests'
  | 'code-to-test-cases'
  | 'schema-to-diagram'
  | 'slow-query-to-fix'
  | 'security-findings-to-fixes'
  | 'weekly-status'
  | 'meeting-notes-to-tasks'
  | 'inbox-to-issues'
  | 'discussion-to-decision';

export type WorkflowInputId =
  | 'ticket'
  | 'page'
  | 'destination'
  | 'pageLocation'
  | 'design'
  | 'component'
  | 'error'
  | 'incident'
  | 'pipeline'
  | 'pullRequest'
  | 'sheet'
  | 'tables'
  | 'period'
  | 'range'
  | 'search'
  | 'scope';

export interface WorkflowInput {
  readonly id: WorkflowInputId;
  readonly optional?: boolean;
}

export interface WorkflowSlot {
  readonly group: WorkflowPlatformGroup;
  /** `write` also reads: the agent looks for duplicates before it writes. */
  readonly access: 'read' | 'write';
  /** English, for the prompt: what this platform is used for. */
  readonly purpose: string;
  readonly optional?: boolean;
}

/** One ready-made job. Text here is for the model; the visible title is translated in the host. */
export interface WorkflowRecipe {
  readonly id: WorkflowRecipeId;
  readonly goal: string;
  readonly slots: readonly WorkflowSlot[];
  readonly inputs: readonly WorkflowInput[];
  readonly steps: readonly string[];
  /** False: the prompt forbids changes to repository files. */
  readonly changesFiles: boolean;
}

/** A slot the user filled with one configured MCP server. */
export interface WorkflowChoice {
  readonly slot: WorkflowSlot;
  readonly server: string;
}

export interface WorkflowAnswer {
  readonly id: WorkflowInputId;
  readonly value: string;
}
