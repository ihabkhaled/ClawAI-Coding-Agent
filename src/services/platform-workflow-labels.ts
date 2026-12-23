import * as vscode from 'vscode';

import type {
  WorkflowInputId,
  WorkflowRecipeId,
} from '../core/platforms/workflows/platform-workflow.types';

/**
 * What the user reads for each recipe. Every message is a literal because the
 * locale generator finds them by scanning for the call; the record type makes
 * a recipe without a title a compile error.
 */
export function workflowTitles(): Readonly<Record<WorkflowRecipeId, string>> {
  return {
    'ticket-to-code': vscode.l10n.t('Plan and code a ticket'),
    'ticket-to-plan': vscode.l10n.t('Plan a ticket without coding'),
    'change-to-ticket': vscode.l10n.t('Update a ticket from the current code change'),
    'spec-to-backlog': vscode.l10n.t('Turn a spec page into a backlog'),
    'spec-check': vscode.l10n.t('Check the code against a spec page'),
    'release-notes-page': vscode.l10n.t('Put release notes on a page'),
    'architecture-page': vscode.l10n.t('Write an architecture page from the code'),
    'refresh-page': vscode.l10n.t('Correct an outdated page from the code'),
    'design-to-component': vscode.l10n.t('Build a component from a design'),
    'component-to-design-notes': vscode.l10n.t('Write design notes for a component'),
    'design-check': vscode.l10n.t('Compare a component with its design'),
    'error-to-fix': vscode.l10n.t('Fix a reported error'),
    'error-to-ticket': vscode.l10n.t('Turn a reported error into a ticket'),
    'incident-timeline': vscode.l10n.t('Build an incident timeline'),
    'pipeline-to-fix': vscode.l10n.t('Fix a failing pipeline'),
    'review-comments-to-fixes': vscode.l10n.t('Work through review comments'),
    'sheet-to-seed-data': vscode.l10n.t('Turn a spreadsheet into seed data'),
    'test-cases-to-tests': vscode.l10n.t('Turn test cases into automated tests'),
    'code-to-test-cases': vscode.l10n.t('Write test cases from the code'),
    'schema-to-diagram': vscode.l10n.t('Draw a diagram of a database schema'),
    'slow-query-to-fix': vscode.l10n.t('Find and fix slow database queries'),
    'security-findings-to-fixes': vscode.l10n.t('Fix security findings'),
    'weekly-status': vscode.l10n.t('Write a weekly status from commits and tickets'),
    'meeting-notes-to-tasks': vscode.l10n.t('Turn meeting notes into tasks'),
    'inbox-to-issues': vscode.l10n.t('Turn bug reports from messages into issues'),
    'discussion-to-decision': vscode.l10n.t('Record a decision from a discussion'),
  };
}

export function workflowInputPrompts(): Readonly<Record<WorkflowInputId, string>> {
  return {
    ticket: vscode.l10n.t('Ticket key or link'),
    page: vscode.l10n.t('Page title or link'),
    destination: vscode.l10n.t('Project, board or repository for the new items'),
    pageLocation: vscode.l10n.t('Space, folder or parent page for the new page'),
    design: vscode.l10n.t('Link to the design file or frame'),
    component: vscode.l10n.t('Name or path of the component'),
    error: vscode.l10n.t('Error or alert link'),
    incident: vscode.l10n.t('What happened, which service, and from when to when'),
    pipeline: vscode.l10n.t('Pipeline run link or branch name'),
    pullRequest: vscode.l10n.t('Pull or merge request link or number'),
    sheet: vscode.l10n.t('Spreadsheet link and tab name'),
    tables: vscode.l10n.t('Database, schema or tables to look at'),
    period: vscode.l10n.t('Period, for example: last 7 days'),
    range: vscode.l10n.t('Release tag or commit range, for example: v1.2..HEAD'),
    search: vscode.l10n.t('Project, channel, folder or search words'),
    scope: vscode.l10n.t('Folder or part of this repository'),
  };
}
