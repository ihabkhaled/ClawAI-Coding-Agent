import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { AGENTS_OVERVIEW_VIEW_ID } from '../../src/core/agents-overview.constants';

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  contributes: { views: Record<string, { id: string }[]> };
};
const extension = readFileSync('src/extension.ts', 'utf8');
const overviewFeature = readFileSync('src/services/features/agents-overview-feature.ts', 'utf8');
const declared = Object.values(manifest.contributes.views)
  .flat()
  .map((view) => view.id);

const treeViews = ['model', 'context', 'history', 'tasks', 'findings', 'artifacts'];

describe('sidebar views are declared and registered', () => {
  it.each(['model', 'context', 'history', 'attention', 'tasks', 'findings', 'artifacts'])(
    'clawAI.%s is contributed in package.json',
    (name) => {
      expect(declared).toContain(`clawAI.${name}`);
    },
  );

  it.each(treeViews)(
    'clawAI.%s is registered in extension.ts with its own StateTreeProvider',
    (name) => {
      expect(extension).toContain(`new StateTreeProvider('${name}'`);
      expect(extension).toMatch(
        new RegExp(`registerTreeDataProvider\\('clawAI\\.${name}', ${name}Tree\\)`, 'u'),
      );
    },
  );

  it('clawAI.attention is a tree view created from the attention provider', () => {
    expect(extension).toContain("new StateTreeProvider('attention'");
    expect(extension).toContain("new AttentionView('clawAI.attention', attentionTree");
  });

  it('clawAI.agentsOverview is contributed and its feature renders the same id', () => {
    expect(AGENTS_OVERVIEW_VIEW_ID).toBe('clawAI.agentsOverview');
    expect(declared).toContain(AGENTS_OVERVIEW_VIEW_ID);
    expect(overviewFeature).toContain('new AgentsOverviewView(AGENTS_OVERVIEW_VIEW_ID');
  });
});
