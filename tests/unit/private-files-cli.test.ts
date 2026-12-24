import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { promptWithContext } from '../../src/sdk/agent-context';
import { childConfig } from '../../src/sdk/agent-team-child';
import { workspacePrivateGuard } from '../../src/sdk/private-files-workspace';
import { withoutPrivateGitPatches, withoutPrivatePatches } from '../../src/sdk/private-git-output';
import { executeWorkspaceTool } from '../../src/sdk/workspace-tool-executor';

import type { ToolLimits } from '../../src/headless/headless-main.types';
import type { AgentConfig } from '../../src/sdk/create-agent.types';

let workspace = '';
const EXCLUDE = ['vault/**', 'plan.md'];

function put(relative: string, text: string): void {
  const target = path.join(workspace, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text, 'utf8');
}

function run(operation: string, args: Record<string, unknown>, exclude = EXCLUDE) {
  const limits: ToolLimits = { workspace, allowedExecutables: [], privateExclude: exclude };
  return executeWorkspaceTool({ toolName: 'workspace.file', operation, arguments: args }, limits);
}

function parent(): AgentConfig {
  return {
    auth: { token: 'x' },
    workspaceRoot: workspace,
    permissions: { allow: ['read'], privateExclude: ['vault/**', 'docs/old/**'] },
  };
}

function child(from: AgentConfig, subdir: string | undefined) {
  return childConfig({
    parent: from,
    link: {} as never,
    grant: {
      granted: ['read'],
      notGranted: [],
      writeScope: undefined,
      writeDeny: undefined,
      parentGlobs: [],
      writes: false,
      httpAllowHosts: [],
      browserAllowHosts: [],
      shell: false,
    },
    request: { workspaceSubdir: subdir } as never,
    root: workspace,
    token: undefined,
  });
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'clawai-private-cli-'));
  put('vault/key.txt', 'the code is swordfish');
  put('plan.md', 'swordfish plan');
  put('src/index.ts', 'export const open = "swordfish";\n');
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('privateExclude reaches the file tools', () => {
  it('refuses read and stat of a private file without quoting it', () => {
    expect(() => run('read', { path: 'vault/key.txt' })).toThrow(/clawAI\.exclude setting/u);
    expect(() => run('stat', { path: 'plan.md' })).toThrow(/excluded/u);
    expect(() => run('read', { path: 'vault/key.txt' })).not.toThrow(/swordfish/u);
  });

  it('leaves private files out of list, glob and search', async () => {
    const listed = JSON.stringify(run('list', { path: '', recursive: true }));
    expect(listed).toContain('src/index.ts');
    expect(listed).not.toContain('key.txt');
    expect(listed).not.toContain('plan.md');
    const found = JSON.stringify(await run('search', { query: 'swordfish' }));
    expect(found).toContain('src/index.ts');
    expect(found).not.toContain('vault');
    expect(found).not.toContain('plan.md');
  });

  it('shows them again when nothing is set', () => {
    expect(run('read', { path: 'plan.md' }, [])).toMatchObject({ path: 'plan.md' });
  });
});

describe('privateExclude reaches the context modes', () => {
  it('refuses a private file as context for file and selection', async () => {
    await expect(
      promptWithContext(
        {
          workspaceRoot: workspace,
          context: { mode: 'file', file: 'plan.md' },
          privateExclude: EXCLUDE,
        },
        'task',
      ),
    ).rejects.toThrow(/excluded/u);
    await expect(
      promptWithContext(
        {
          workspaceRoot: workspace,
          context: { mode: 'selection', selection: 'vault/key.txt:1-1' },
          privateExclude: EXCLUDE,
        },
        'task',
      ),
    ).rejects.toThrow(/excluded/u);
  });

  it('leaves private files out of the workspace context', async () => {
    const built = await promptWithContext(
      { workspaceRoot: workspace, context: { mode: 'workspace' }, privateExclude: EXCLUDE },
      'task',
    );
    expect(built.prompt).toContain('src/index.ts');
    expect(built.prompt).not.toContain('swordfish plan');
    expect(built.prompt).not.toContain('the code is swordfish');
  });

  it('honours an ignore file even with no setting', async () => {
    put('.clawai/ignore', 'src/\n');
    await expect(
      promptWithContext(
        { workspaceRoot: workspace, context: { mode: 'file', file: 'src/index.ts' } },
        'task',
      ),
    ).rejects.toThrow(/\.clawai\/ignore/u);
  });
});

describe('git patches of private files', () => {
  const patch = [
    'diff --git a/src/index.ts b/src/index.ts',
    '+ok',
    'diff --git a/plan.md b/plan.md',
    '+swordfish plan',
    'diff --git a/vault/my key.txt b/vault/my key.txt',
    '+swordfish space',
    '',
  ].join('\n');

  it('drops those sections and keeps the rest', () => {
    const guard = workspacePrivateGuard(workspace, EXCLUDE);
    const kept = withoutPrivatePatches(patch, guard);
    expect(kept).toContain('+ok');
    expect(kept).not.toContain('swordfish');
  });

  it('never shows the tail of a private patch when the answer was cut', () => {
    const guard = workspacePrivateGuard(workspace, EXCLUDE);
    const cutInPlan =
      'diff --git a/src/a.ts b/src/a.ts\n+ok\n\n... 9000 characters omitted ...\n+swordfish tail of plan.md\ndiff --git a/src/b.ts b/src/b.ts\n+fine\n';
    const kept = withoutPrivatePatches(cutInPlan, guard);
    expect(kept).not.toContain('swordfish');
    expect(kept).toContain('+ok');
    expect(kept).toContain('+fine');
    const headLost = '+swordfish tail of plan.md\ndiff --git a/src/b.ts b/src/b.ts\n+fine\n';
    expect(withoutPrivatePatches(headLost, guard)).not.toContain('swordfish');
    expect(withoutPrivatePatches(headLost, guard)).toContain('+fine');
    const shown =
      'commit abc\nMessage\n\n... 5 characters omitted ...\n+swordfish\ndiff --git a/src/b.ts b/src/b.ts\n+fine\n';
    const out = withoutPrivatePatches(shown, guard, 'show');
    expect(out).toContain('commit abc');
    expect(out).not.toContain('swordfish');
  });

  it('filters the stdout of diff and show only', () => {
    const guard = workspacePrivateGuard(workspace, EXCLUDE);
    const diff = withoutPrivateGitPatches('diff', { stdout: patch }, guard) as { stdout: string };
    expect(diff.stdout).not.toContain('swordfish');
    expect(withoutPrivateGitPatches('log', { stdout: patch }, guard)).toEqual({ stdout: patch });
  });
});

describe('ignore files above a sub-agent folder', () => {
  it('still apply to its tools, up to the workspace root', () => {
    put('.clawai/ignore', 'app/hidden.txt\n');
    put('app/hidden.txt', 'swordfish above');
    put('app/open.txt', 'fine');
    const inFolder = path.join(workspace, 'app');
    const limits: ToolLimits = {
      workspace: inFolder,
      allowedExecutables: [],
      privateAbove: { workspace, folder: 'app' },
    };
    const call = (file: string, own: ToolLimits) =>
      executeWorkspaceTool(
        { toolName: 'workspace.file', operation: 'read', arguments: { path: file } },
        own,
      );
    expect(() => call('hidden.txt', limits)).toThrow(/\.clawai\/ignore/u);
    expect(call('open.txt', limits)).toMatchObject({ path: 'open.txt' });
    expect(call('hidden.txt', { workspace: inFolder, allowedExecutables: [] })).toBeDefined();
  });

  it('is handed to a child by its parent, also for a child of a child', () => {
    const base = {
      auth: { token: 'x' },
      workspaceRoot: workspace,
      permissions: { allow: ['read' as const] },
    };
    expect(child(base, 'app').permissions?.privateAbove).toEqual({ workspace, folder: 'app' });
    const nested = child(
      { ...base, permissions: { allow: ['read'], privateAbove: { workspace, folder: 'app' } } },
      'lib',
    );
    expect(nested.permissions?.privateAbove).toEqual({ workspace, folder: 'app/lib' });
  });
});

describe('a child agent of a team', () => {
  it('keeps the private list of its parent', () => {
    expect(child(parent(), undefined).permissions?.privateExclude).toEqual([
      'vault/**',
      'docs/old/**',
    ]);
  });

  it('reads the list from inside its own folder', () => {
    expect(child(parent(), 'docs').permissions?.privateExclude).toEqual(['old/**']);
  });
});
