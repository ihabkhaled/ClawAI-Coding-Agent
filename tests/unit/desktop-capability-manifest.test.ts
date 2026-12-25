import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));
const release = vi.hoisted(() => ({ on: true }));
vi.mock('../../src/core/desktop-screen.constants', async (original) => ({
  ...(await original()),
  // The source constant is true; this file also asks what a build with it off would advertise.
  get DESKTOP_SCREEN_RELEASED() {
    return release.on;
  },
}));

import { executableToolDefinitions } from '../../src/core/runtime/runtime-executable-tools';
import { desktopToolDefinition } from '../../src/infrastructure/desktop-tool-executor';
import { buildRuntimeCapabilityManifest } from '../../src/infrastructure/vscode-runtime-target-adapter';

import type { RuntimeHostProbe } from '../../src/infrastructure/vscode-runtime-target.types';

const probe = (container: boolean): RuntimeHostProbe => ({
  architecture: 'x64',
  extensionKind: 'workspace',
  extensionVersion: '1.0.0',
  platform: 'linux',
  remoteName: undefined,
  shell: '/bin/bash',
  uiKind: 'desktop',
  vscodeVersion: '1.110.0',
  workspaceFolders: [{ name: 'w', scheme: 'file', uri: 'file:///w' }],
  workspaceTrusted: true,
  databaseProfilesConfigured: false,
  prerequisites: {
    browser: false,
    container,
    database: false,
    elevation: false,
    git: true,
    process: true,
  },
});

const offered = (container: boolean): readonly string[] =>
  executableToolDefinitions(
    [desktopToolDefinition],
    buildRuntimeCapabilityManifest(probe(container), {
      manifestId: 'manifest_desktop_000001',
      generatedAt: '2026-12-25T00:00:00.000Z',
    }),
  ).map(({ name }) => name);

describe('desktop.screen in the capability manifest', () => {
  it('case 55: a released build on a host with containers can offer it to a run', () => {
    release.on = true;

    expect(offered(true)).toEqual(['desktop.screen']);
  });

  it('is not advertised without a container engine', () => {
    release.on = true;

    expect(offered(false)).toEqual([]);
  });

  it('is not advertised while the build switch is off', () => {
    release.on = false;

    expect(offered(true)).toEqual([]);
  });
});
