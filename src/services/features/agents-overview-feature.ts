import * as vscode from 'vscode';

import { AGENTS_OVERVIEW_VIEW_ID } from '../../core/agents-overview.constants';
import { agentsOverviewItems } from '../../views/agents-overview-items';
import { AgentsOverviewView } from '../../views/agents-overview-view';
import { AgentsOverviewActions } from '../agents-overview-actions';
import { AgentsOverviewSource } from '../agents-overview-source';
import { panelPagesFor } from '../panel-pages/panel-page-registry';
import { treeRow } from '../panel-pages/tree-rows';

import type { RegisterFeature } from '../feature-host.types';

/** The Agents view: everything running, what it is doing and what waits on the user. */
export const registerAgentsOverview: RegisterFeature = (host) => {
  const source = new AgentsOverviewSource({
    state: host.state,
    subAgents: host.studio.subAgents,
    processes: host.studio.processes,
    schedules: host.studio.schedules,
    resumedRunLabel: vscode.l10n.t('Run resumed after a restart'),
  });
  const actions = new AgentsOverviewActions({
    source,
    coordinator: host.coordinator,
    studio: host.studio,
  });
  return [
    new AgentsOverviewView(AGENTS_OVERVIEW_VIEW_ID, source),
    source,
    panelPagesFor(host.chatView).add('agents', () => {
      const rows = source.rows();
      return {
        title: vscode.l10n.t('Agents and runs'),
        sections: [
          {
            rows: agentsOverviewItems(rows).map((item, index) => {
              const row = rows[index];
              return row?.actions.includes('stop') === true
                ? {
                    ...treeRow(item),
                    buttons: [
                      {
                        label: vscode.l10n.t('Stop'),
                        command: 'clawAI.stopAgentsOverviewRow',
                        args: [row.id],
                      },
                    ],
                  }
                : treeRow(item);
            }),
          },
        ],
      };
    }),
    vscode.commands.registerCommand('clawAI.openAgentsOverviewRow', actions.open),
    vscode.commands.registerCommand('clawAI.stopAgentsOverviewRow', actions.stop),
    vscode.commands.registerCommand('clawAI.approveAgentsOverviewRow', actions.approve),
  ];
};
