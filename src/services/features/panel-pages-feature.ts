import * as vscode from 'vscode';

import {
  panelPageRequestSchema,
  numberPage,
  panelPagesFor,
} from '../panel-pages/panel-page-registry';
import { workspaceCheckpoints } from '../workspace-checkpoints';
import { workspacePluginStore } from '../workspace-plugins';

import { permissionsPage, serverPage, settingsPage, usagePage } from './panel-pages-account';
import {
  filesPage,
  findingsPage,
  historyPage,
  needsYouPage,
  pairPage,
  pluginsPage,
  rewindPage,
} from './panel-pages-work';

import type { PanelPage, PanelPageBuilder, PanelPageCommand } from '../../core/panel-page.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

export const PANEL_PAGES_EXTRA_ID = 'panel-pages';

function selectedFolder(host: FeatureHost): vscode.Uri | undefined {
  try {
    return host.workspaceScope.selectedFolder().uri;
  } catch {
    return undefined;
  }
}

async function plugins(host: FeatureHost): Promise<PanelPage> {
  const store = workspacePluginStore(host.context.globalStorageUri, () => selectedFolder(host));
  const servers = host.configuration.mcpServers();
  const names = typeof servers === 'object' && servers !== null ? Object.keys(servers) : [];
  return pluginsPage((await store.list()).plugins, names);
}

function builders(host: FeatureHost): Readonly<Record<string, PanelPageBuilder>> {
  const snapshot = (): FeatureHost['state']['snapshot'] => host.state.snapshot;
  return {
    history: () => historyPage(snapshot().history, new Date()),
    settings: () => settingsPage(snapshot()),
    server: () => serverPage(snapshot()),
    permissions: () => permissionsPage(snapshot()),
    usage: () => usagePage(snapshot()),
    rewind: () =>
      rewindPage(workspaceCheckpoints(host.studio, host.context.workspaceState).checkpoints()),
    'needs-you': () => needsYouPage(snapshot(), Date.now()),
    findings: () => findingsPage(snapshot().findings),
    files: () => filesPage(snapshot().artifacts),
    plugins: () => plugins(host),
    pair: () => pairPage(),
  };
}

/** Builds the pages drawn inside the chat panel and runs what their buttons name. */
export const registerPanelPages: RegisterFeature = (host) => {
  const registry = panelPagesFor(host.chatView);
  /** What each panel was last shown, so a number from it means only that page's command. */
  const shown = new Map<string, { id: string; actions: readonly PanelPageCommand[] }>();
  return [
    ...Object.entries(builders(host)).map(([id, build]) => registry.add(id, build)),
    host.chatView.extras.on(PANEL_PAGES_EXTRA_ID, async (payload, panel) => {
      const request = panelPageRequestSchema.safeParse(payload);
      if (!request.success) return;
      const last = shown.get(panel.sessionId);
      const send = async (id: string): Promise<void> => {
        const page = await registry.build(id);
        if (page === undefined) return;
        const numbered = numberPage(id, page);
        shown.set(panel.sessionId, { id, actions: numbered.actions });
        await panel.reply(numbered.page);
      };
      if (request.data.kind === 'open') {
        await send(request.data.page);
        return;
      }
      const action = last?.actions[request.data.action];
      if (last === undefined || action === undefined) return;
      await vscode.commands.executeCommand(action.command, ...(action.args ?? []));
      if (action.leaves !== true) await send(last.id);
    }),
  ];
};
