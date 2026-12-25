import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { CI_NODE_IMAGE } from '../../scripts/ship-lib.mjs';

const ROOT = path.resolve(__dirname, '..', '..');

/** The lowest patched release of each Node line we may build on (security release 2026-12). */
const SECURITY_FLOORS: ReadonlyMap<number, string> = new Map([
  [22, '22.24.0'],
  [24, '24.24.0'],
  [26, '26.15.1'],
]);

const WORKFLOWS = '.github/workflows';

/** A `node:<version or channel>` image name; `node:fs` and other module names are not one. */
const NODE_IMAGE = /(?<![\w/.-])node:(?:\d+(?:\.\d+)*|lts|latest|current|alpine|slim)\b/u;

function read(relative: string): string {
  return readFileSync(path.join(ROOT, relative), 'utf8').replace(/\r\n/gu, '\n');
}

function filesUnder(relative: string): string[] {
  if (!existsSync(path.join(ROOT, relative))) return [];
  return readdirSync(path.join(ROOT, relative), { withFileTypes: true }).flatMap((entry) => {
    const child = `${relative}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(child) : [child];
  });
}

/** True when `version` is a whole `x.y.z` at or above the floor of its own line. */
function isPatched(version: string): boolean {
  if (!/^\d+\.\d+\.\d+$/u.test(version)) return false;
  const floor = SECURITY_FLOORS.get(Number(version.split('.')[0]));
  return floor !== undefined && version.localeCompare(floor, 'en', { numeric: true }) >= 0;
}

/** Every place a file could name its own Node version instead of reading `.nvmrc`. */
function literalVersions(text: string): string[] {
  return text.split('\n').filter((line) => /node-version\s*:/u.test(line) || NODE_IMAGE.test(line));
}

describe('.nvmrc is the one place that names the Node version', () => {
  it('holds one exact release at or above the security floor', () => {
    const version = read('.nvmrc').trim();

    expect(version).toMatch(/^\d+\.\d+\.\d+$/u);
    expect(isPatched(version), version).toBe(true);
  });

  it('refuses a release below the floor, a bare line and an unknown line', () => {
    for (const bad of ['22.23.5', '22', 'lts/jod', '23.1.0', '24.23.9', '26.15.0']) {
      expect(isPatched(bad), bad).toBe(false);
    }
    for (const good of ['22.24.0', '22.100.0', '24.24.0', '26.15.1']) {
      expect(isPatched(good), good).toBe(true);
    }
  });

  it('recognises a literal version and leaves module names alone', () => {
    for (const bad of [
      'node-version: 22',
      'FROM node:22-bookworm',
      "image = 'node:22.24.0'",
      'node:lts',
    ]) {
      expect(literalVersions(bad), bad).toHaveLength(1);
    }
    for (const good of [
      'node-version-file: .nvmrc',
      "from 'node:fs';",
      'FROM node:${NODE_VERSION}',
    ]) {
      expect(literalVersions(good), good).toEqual([]);
    }
  });

  it('is what every setup-node step of every workflow reads', () => {
    const wrong = filesUnder(WORKFLOWS).filter((file) => {
      const text = read(file);
      const steps = text.match(/uses:\s*actions\/setup-node@/gu)?.length ?? 0;
      const reads = text.match(/node-version-file:\s*\.nvmrc\b/gu)?.length ?? 0;
      return steps !== reads;
    });

    expect(filesUnder(WORKFLOWS).length).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  it('is not copied into a workflow, script, Dockerfile or compose file', () => {
    const files = [
      ...filesUnder(WORKFLOWS),
      ...filesUnder('scripts'),
      ...filesUnder('resources').filter((file) => /Dockerfile|compose/u.test(file)),
      ...filesUnder('tests').filter((file) => /Dockerfile|compose[^/]*\.ya?ml$/u.test(file)),
    ];
    const copies = files.flatMap((file) =>
      literalVersions(read(file)).map((line) => `${file}: ${line.trim()}`),
    );

    expect(copies).toEqual([]);
  });

  it('is the image of the ship gate', () => {
    expect(CI_NODE_IMAGE).toBe(`node:${read('.nvmrc').trim()}-bookworm`);
  });

  it('stays out of the extension package', () => {
    expect(read('.vscodeignore').split('\n')).toContain('.nvmrc');
  });
});
