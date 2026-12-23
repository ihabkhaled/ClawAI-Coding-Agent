// Writes THIRD_PARTY_NOTICES.txt from the runtime dependency tree.
//
// The bundle and the copied native binaries carry other people's code, and MIT,
// ISC, BSD and Apache-2.0 each require their notice text to travel with a copy.
// `node_modules` is not shipped, so the texts are collected here, at build time,
// into one file that is.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const PERMISSIVE = [
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'Unlicense',
  'WTFPL',
  'Zlib',
];
const NOTICE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/iu;

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Finds a package the way Node does: nearest node_modules first, then the top one. */
function locate(name, from) {
  for (const base of [join(from, 'node_modules'), 'node_modules']) {
    const directory = join(base, name);
    if (existsSync(join(directory, 'package.json'))) return directory;
  }
  return undefined;
}

/** Every package that ships: the runtime dependencies and what they need, sorted by name. */
export function runtimePackages(rootPackage = 'package.json') {
  const root = readJson(rootPackage);
  const found = new Map();
  const queue = Object.keys(root.dependencies ?? {}).map((name) => ({ name, from: '.' }));
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (found.has(next.name)) continue;
    const directory = locate(next.name, next.from);
    if (directory === undefined) continue;
    const manifest = readJson(join(directory, 'package.json'));
    found.set(next.name, { name: next.name, directory, manifest });
    for (const dependency of [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.optionalDependencies ?? {}),
    ]) {
      queue.push({ name: dependency, from: directory });
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Which side of an "A OR B" expression ClawAI relies on: the first permissive one. */
export function licenceChosen(expression) {
  const alternatives = expression.replace(/[()]/gu, '').split(/\s+OR\s+/u);
  if (alternatives.length < 2) return undefined;
  return alternatives.find((alternative) =>
    alternative.split(/\s+AND\s+/u).every((id) => PERMISSIVE.includes(id.trim())),
  );
}

function licenceOf(manifest) {
  if (typeof manifest.license === 'string') return manifest.license;
  return 'UNKNOWN';
}

function textsOf(directory) {
  return (
    readdirSync(directory)
      .filter((file) => NOTICE_FILE.test(file))
      .sort()
      // Some packages ship CRLF licence texts. Git stores this file with LF, so keeping them
      // made every rebuild on GitHub look like an uncommitted change and blocked the release.
      .map((file) => ({
        file,
        text: readFileSync(join(directory, file), 'utf8').replaceAll('\r\n', '\n').trim(),
      }))
      .filter((entry) => entry.text !== '')
  );
}

function entryFor({ name, directory, manifest }) {
  const expression = licenceOf(manifest);
  const chosen = licenceChosen(expression);
  const repository =
    typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
  const lines = [`${name}@${manifest.version}`, `Licence: ${expression}`];
  if (chosen !== undefined)
    lines.push(
      `${name} is offered under ${expression.replace(/[()]/gu, '')}; ClawAI uses it under ${chosen}.`,
    );
  if (repository !== undefined) lines.push(`Source: ${repository}`);
  const texts = textsOf(directory);
  if (texts.length === 0)
    lines.push('The package ships no licence file; the licence above is the one it declares.');
  for (const { file, text } of texts) lines.push('', `--- ${file} ---`, text);
  return lines.join('\n');
}

export function buildNotices(packages = runtimePackages()) {
  const header = [
    'Third-party notices for the ClawAI coding agent extension',
    '',
    'The extension bundles the packages below. Each keeps its own licence, reproduced here as',
    'that licence requires. ClawAI itself is under Apache-2.0 with the Commons Clause (see LICENSE).',
  ].join('\n');
  return `${[header, ...packages.map(entryFor)].join(`\n\n${'='.repeat(72)}\n\n`)}\n`;
}

export function writeThirdPartyNotices(target = 'THIRD_PARTY_NOTICES.txt') {
  writeFileSync(target, buildNotices(), { encoding: 'utf8' });
  return target;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/'))
) {
  process.stdout.write(`${writeThirdPartyNotices()}\n`);
}
