import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  buildWindowsElevationScript,
  encodePowershellCommand,
  powershellLiteral,
  quoteWindowsArgument,
} from '../../src/infrastructure/windows-elevation-script';

const onWindows = process.platform === 'win32';

const awkward = [
  'plain',
  'with space',
  'has "double" quotes',
  "it's single",
  '\u2018smart\u2019 quotes',
  'dollar $env:USERNAME and $(Get-Date)',
  'back`tick `n',
  'semi; Write-Output pwned; #',
  'line one\nline two',
  'C:\\path with space\\',
  'trailing\\\\',
  '\u00e9\u00e8 \u0645\u0631\u062d\u0628\u0627 \u4f60\u597d \u3053\u3093\u306b\u3061\u306f \u{1F600}',
];

describe('windows elevation script', () => {
  it('shows the old -Command form leaves $args empty (the bug)', () => {
    // Kept as a record of why -EncodedCommand is used: extra words after -Command become command text.
    if (!onWindows) return;
    const result = spawnSync(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$args.Count', 'a', 'b'],
      { encoding: 'utf8' },
    );
    expect(result.stdout.trim()).not.toBe('2');
  });

  it('puts no value outside a quoted literal', () => {
    for (const value of awkward) {
      const literal = powershellLiteral(value);
      expect(literal.startsWith("'")).toBe(true);
      expect(literal.endsWith("'")).toBe(true);
      const inner = literal.slice(1, -1);
      expect(inner.replaceAll(/['\u2018\u2019\u201A\u201B]{2}/gu, '')).not.toMatch(
        /['\u2018\u2019\u201A\u201B]/u,
      );
    }
  });

  it('refuses a NUL character', () => {
    expect(() => powershellLiteral('a\0b')).toThrow(/NUL/u);
    expect(() => quoteWindowsArgument('a\0b')).toThrow(/NUL/u);
  });

  it('only asks for administrator when told to', () => {
    expect(buildWindowsElevationScript('node.exe', ['a'])).toContain('-Verb RunAs');
    expect(buildWindowsElevationScript('node.exe', ['a'], { elevate: false })).not.toContain(
      'RunAs',
    );
  });

  it('encodes the script as UTF-16 base64', () => {
    const script = buildWindowsElevationScript('node.exe', ['\u4f60']);
    expect(Buffer.from(encodePowershellCommand(script), 'base64').toString('utf16le')).toBe(script);
  });

  it.skipIf(!onWindows)(
    'delivers every awkward argument unchanged and runs nothing extra (not elevated)',
    () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'clawai-elev-test-'));
      try {
        const out = path.join(folder, 'argv.json');
        const marker = path.join(folder, 'pwned.txt');
        const probe = path.join(folder, 'probe.cjs');
        const values = [...awkward, `x; New-Item '${marker}'`];
        // The probe writes the arguments it received as JSON.
        const writeProbe = spawnSync(
          process.execPath,
          [
            '-e',
            `require('fs').writeFileSync(process.argv[1], "require('fs').writeFileSync(" + JSON.stringify(process.argv[2]) + ", JSON.stringify(process.argv.slice(2)))")`,
            probe,
            out,
          ],
          { encoding: 'utf8' },
        );
        expect(writeProbe.status).toBe(0);
        const script = buildWindowsElevationScript(process.execPath, [probe, out, ...values], {
          elevate: false,
        });
        const run = spawnSync(
          'powershell.exe',
          [
            '-NoLogo',
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            encodePowershellCommand(script),
          ],
          { encoding: 'utf8' },
        );
        expect(run.status, run.stderr).toBe(0);
        const received = JSON.parse(readFileSync(out, 'utf8')) as string[];
        expect(received.slice(1)).toEqual(values);
        expect(() => readFileSync(marker)).toThrow();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );
});
