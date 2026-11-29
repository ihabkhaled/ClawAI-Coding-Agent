import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { assertNoDesktopWindow } from '../../scripts/desktop-window-guard.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** Source that opens an editor window: the test runner, or a debugging-port launch. */
const OPENS_A_WINDOW = /\brunTests\(|--remote-debugging-port=/u;

const launchers = ['scripts', 'tests/vscode-e2e'].flatMap((directory) =>
  readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(?:mjs|cjs|ts)$/u.test(name))
    .map((name) => join(directory, name))
    .filter((file) => OPENS_A_WINDOW.test(readFileSync(join(root, file), 'utf8'))),
);

describe('desktop window guard', () => {
  it.each(['win32', 'darwin'])('refuses to open a window on a %s desktop', (platform) => {
    expect(() => {
      assertNoDesktopWindow('extension-host lane', { platform, env: {} });
    }).toThrow(/takes focus/u);
  });

  it.each([
    ['Linux, where the lane runs under xvfb', { platform: 'linux', env: {} }],
    ['CI on any platform', { platform: 'win32', env: { CI: 'true' } }],
    ['a person who opted in', { platform: 'win32', env: { CLAW_ALLOW_DESKTOP_WINDOWS: '1' } }],
  ])('allows %s', (_label, host) => {
    expect(() => {
      assertNoDesktopWindow('extension-host lane', host);
    }).not.toThrow();
  });

  it('accepts only the exact opt-in values', () => {
    const env = { CI: 'false', CLAW_ALLOW_DESKTOP_WINDOWS: 'true' };
    expect(() => {
      assertNoDesktopWindow('extension-host lane', { platform: 'win32', env });
    }).toThrow(/takes focus/u);
  });

  it('runs every real editor-browser test headless, so it opens no window', () => {
    const lanes = readdirSync(join(root, 'tests'), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(root, 'tests', name), 'utf8'))
      .filter((source) => source.includes('new PlaywrightBrowserDriver' + '('))
      .filter((source) => !source.includes("vi.mock('playwright-core'"));
    expect(lanes.length).toBeGreaterThanOrEqual(1);
    for (const source of lanes) expect(source).toContain('headless: true');
  });

  it('is called by every launcher that opens an editor window', () => {
    expect(launchers.length).toBeGreaterThanOrEqual(3);
    const unguarded = launchers.filter(
      (file) => !readFileSync(join(root, file), 'utf8').includes('assertNoDesktopWindow('),
    );
    expect(unguarded).toEqual([]);
  });
});
