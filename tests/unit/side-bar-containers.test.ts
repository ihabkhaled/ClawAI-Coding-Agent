import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { chatViewMove } from '../../src/core/panel-placement';
import { SIDE_BAR_CONTAINER_IDS } from '../../src/core/panel-placement.constants';

interface Container {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
}

interface View {
  readonly id: string;
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  engines: { vscode: string };
  devDependencies: Record<string, string>;
  contributes: {
    commands: { command: string; title: string }[];
    viewsContainers: { activitybar?: Container[]; secondarySidebar?: Container[] };
    views: Record<string, View[]>;
  };
};
const lockfile = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, { version?: string }>;
};

/** The first `major.minor` in a range such as `^1.106.0`. */
function floorOf(range: string): [number, number] {
  const match = /(\d+)\.(\d+)/u.exec(range);
  return [Number(match?.[1]), Number(match?.[2])];
}

const SECONDARY_SIDEBAR_FLOOR: [number, number] = [1, 106];

describe('the Secondary Side Bar container', () => {
  const [secondary] = manifest.contributes.viewsContainers.secondarySidebar ?? [];

  it('is contributed once, under the key VS Code 1.106 introduced', () => {
    expect(manifest.contributes.viewsContainers.secondarySidebar).toHaveLength(1);
    expect(secondary?.id).toBe(SIDE_BAR_CONTAINER_IDS.secondary);
  });

  it('keeps the Activity Bar container the code believes it has', () => {
    expect(manifest.contributes.viewsContainers.activitybar?.map((entry) => entry.id)).toEqual([
      SIDE_BAR_CONTAINER_IDS.primary,
    ]);
  });

  it('has an icon that exists and a localized title', () => {
    expect(existsSync(secondary?.icon ?? 'missing')).toBe(true);
    expect(secondary?.title).toMatch(/^%.+%$/u);
  });

  it("starts empty, so today is the default placement and the move is the user's choice", () => {
    expect(manifest.contributes.views[SIDE_BAR_CONTAINER_IDS.secondary]).toBeUndefined();
    const primary = manifest.contributes.views[SIDE_BAR_CONTAINER_IDS.primary] ?? [];
    expect(primary.map((view) => view.id)).toContain('clawAI.chat');
  });

  it('is the destination the move command asks VS Code for', () => {
    const { destinationId } = chatViewMove('secondary');
    expect(destinationId).toBe(`workbench.view.extension.${secondary?.id ?? ''}`);
  });

  it('is reached by a contributed command in each direction, both localized', () => {
    const titles = new Map(
      manifest.contributes.commands.map((entry) => [entry.command, entry.title]),
    );
    expect(titles.get('clawAI.moveChatToSecondarySideBar')).toBe(
      '%command.moveChatToSecondarySideBar%',
    );
    expect(titles.get('clawAI.moveChatToPrimarySideBar')).toBe(
      '%command.moveChatToPrimarySideBar%',
    );
  });
});

describe('the VS Code floor', () => {
  const [major, minor] = floorOf(manifest.engines.vscode);

  it('is at least the release that can contribute a Secondary Side Bar container', () => {
    expect(major).toBe(SECONDARY_SIDEBAR_FLOOR[0]);
    expect(minor).toBeGreaterThanOrEqual(SECONDARY_SIDEBAR_FLOOR[1]);
  });

  it('is the version the typings describe, so no newer API compiles', () => {
    expect(floorOf(manifest.devDependencies['@types/vscode'] ?? '')).toEqual([major, minor]);
    const locked = lockfile.packages['node_modules/@types/vscode']?.version ?? '';
    const [lockedMajor, lockedMinor] = floorOf(locked);
    expect(lockedMajor).toBe(major);
    expect(lockedMinor).toBe(minor);
  });
});

describe('the move commands in every language', () => {
  const locales = ['ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'ja', 'pt', 'ru', 'th', 'zh'];
  const english = JSON.parse(readFileSync('package.nls.json', 'utf8')) as Record<string, string>;

  it.each(locales)('translates both commands for %s', (locale) => {
    const translated = JSON.parse(readFileSync(`package.nls.${locale}.json`, 'utf8')) as Record<
      string,
      string
    >;
    for (const key of ['command.moveChatToSecondarySideBar', 'command.moveChatToPrimarySideBar']) {
      expect(translated[key], `${locale} ${key}`).toBeTruthy();
      expect(translated[key], `${locale} ${key} is still English`).not.toBe(english[key]);
    }
    expect(translated['command.moveChatToPrimarySideBar']).not.toBe(
      translated['command.moveChatToSecondarySideBar'],
    );
  });
});
