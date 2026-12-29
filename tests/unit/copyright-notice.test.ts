import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyrightMarkup } from '../../src/core/copyright-markup';
import { COPYRIGHT_CLI_LINE } from '../../src/core/copyright.constants';
import { runHeadlessCli } from '../../src/headless/headless-cli';
import { runOrchestrateCli } from '../../src/headless/orchestrate-cli';
import { renderChatMarkup } from '../../src/webview/chat-markup';

// The licence (LICENSE, "Copyright Notice Condition") requires the notice and its
// link on every surface. A surface that loses it fails here (docs/adr/0013).
const HOLDER = '© 2026 ClawAI (claw-ai.co).';

function capture(): { io: Parameters<typeof runHeadlessCli>[2]; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: { stdout: (text) => out.push(text), stderr: (text) => err.push(text) },
    out,
    err,
  };
}

function panel(translate: (message: string) => string, language = 'en'): string {
  return renderChatMarkup({
    cspSource: 'vscode-webview://test',
    language,
    logoUri: 'icon.png',
    nonce: 'n',
    scriptUri: 'chat.js',
    styleUri: 'chat.css',
    translate,
  });
}

describe('copyright notice', () => {
  it('links the whole line to claw-ai.co and keeps the holder left to right', () => {
    const html = copyrightMarkup('All rights reserved.');

    expect(html).toContain('href="https://claw-ai.co"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain(`<bdi dir="ltr">${HOLDER}</bdi> All rights reserved.</a>`);
  });

  it('shows in the panel whether or not the user is connected, and in the connection settings', () => {
    const html = panel((message) => message);
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const settings = html.slice(html.indexOf('id="connectionSettingsPanel"'));

    // Under both states' containers and inside neither, so hiding either never hides the notice.
    const notice = main.indexOf('class="copyright-notice"');
    expect(notice).toBeGreaterThan(main.indexOf('id="connectionGate"'));
    expect(notice).toBeGreaterThan(main.indexOf('class="composer'));
    expect(settings.slice(0, settings.indexOf('</section>'))).toContain(HOLDER);
  });

  it('is translated and escaped with the rest of the panel', () => {
    const html = panel(
      (message) => (message === 'All rights reserved.' ? '<حقوق>' : message),
      'ar',
    );

    expect(html).toContain(`<bdi dir="ltr">${HOLDER}</bdi> &lt;حقوق&gt;</a>`);
  });

  it('is on every walkthrough page in every language, translated', () => {
    const root = join('media', 'walkthrough');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.md'),
    );
    const lines = files.map((file) =>
      readFileSync(join(root, file), 'utf8').trimEnd().split('\n').at(-1),
    );

    expect(files).toHaveLength(9 * 13);
    for (const line of lines) {
      expect(line).toMatch(/^\[© 2026 ClawAI \(claw-ai\.co\)\. .+\]\(https:\/\/claw-ai\.co\)$/u);
    }
    expect(new Set(lines).size).toBe(13);
  });

  it('ends the command line help of both commands', async () => {
    for (const run of [runHeadlessCli, runOrchestrateCli]) {
      const { io, out } = capture();

      expect(await run(['--help'], {}, io, { cwd: process.cwd() })).toBe(0);
      expect(out.join('').trimEnd().endsWith(COPYRIGHT_CLI_LINE)).toBe(true);
    }
  });

  it('never reaches stdout outside --help, so JSON output stays parseable', async () => {
    const { io, out } = capture();
    const code = await runHeadlessCli(['--json', '--no-such-flag'], {}, io, { cwd: process.cwd() });

    expect(code).toBe(2);
    expect(out).toEqual([]);
  });

  it('ships the licence and the notice, and the manifest points at them', () => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { license: string };
    const ignored = readFileSync('.vscodeignore', 'utf8').split('\n');
    const licence = readFileSync('LICENSE', 'utf8');

    expect(manifest.license).toBe('SEE LICENSE IN LICENSE');
    expect(ignored).not.toContain('LICENSE');
    expect(ignored).not.toContain('NOTICE');
    expect(licence).toContain('“Commons Clause” License Condition v1.0');
    expect(licence).toContain('Copyright Notice Condition');
    expect(licence).toContain('Version 2.0, January 2004');
    expect(readFileSync('NOTICE', 'utf8')).toContain('stay under it');
  });
});
