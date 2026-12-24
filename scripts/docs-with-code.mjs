#!/usr/bin/env node
// Every commit that changes code also changes a document, or says why not.
//
//   node scripts/docs-with-code.mjs --range <a>..<b>       every commit in the range (CI)
//   node scripts/docs-with-code.mjs --message <file>       the staged change and its message (commit-msg hook)
//
// The commit message carries one line:
//   Docs: updated <what>            and the commit changes at least one document
//   Docs: none - <why, 3+ words>    for a change that teaches nothing (a typo, a rename)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const CODE =
  /^(?:src|dashboard|deploy|tools|scripts|media|\.github\/workflows)\/|^(?:package\.json|Dockerfile|docker-compose\.yml)$/u;
const DOC = /\.(?:md|mdc)$/u;
const BOT = /\[bot\]|dependabot/iu;

/** The problem with one commit, or undefined when code and documents moved together. */
export function docsProblem({ files, message, author = '' }) {
  if (BOT.test(author)) return undefined;
  if (!files.some((file) => CODE.test(file) && !DOC.test(file))) return undefined;
  const line = /^Docs:\s*(.+)$/mu.exec(message)?.[1]?.trim();
  if (line === undefined) return 'changes code but its message has no "Docs:" line';
  const none = /^none\b[\s:\u2013\u2014-]*(.*)$/iu.exec(line);
  if (none !== null) {
    return none[1].split(/\s+/u).filter(Boolean).length >= 3
      ? undefined
      : '"Docs: none" needs a reason of at least three words';
  }
  return files.some((file) => DOC.test(file))
    ? undefined
    : 'says "Docs: updated" but changes no document';
}

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 });
const lines = (text) => text.split(/\r?\n/u).filter(Boolean);

function commitsOf(range) {
  return lines(git('rev-list', '--no-merges', range)).map((sha) => ({
    name: git('log', '-1', '--format=%h %s', sha).trim(),
    author: git('log', '-1', '--format=%an', sha).trim(),
    message: git('log', '-1', '--format=%B', sha),
    files: lines(git('diff-tree', '--no-commit-id', '--name-only', '-r', '--root', sha)),
  }));
}

function main([mode, value]) {
  let commits;
  if (mode === '--range' && value) commits = commitsOf(value);
  else if (mode === '--message' && value) {
    commits = [
      {
        name: 'this commit',
        message: readFileSync(value, 'utf8'),
        files: lines(git('diff', '--cached', '--name-only')),
      },
    ];
  } else {
    process.stderr.write('usage: docs-with-code.mjs --range <a>..<b> | --message <file>\n');
    return 2;
  }
  const problems = commits.flatMap((commit) => {
    const problem = docsProblem(commit);
    return problem === undefined ? [] : [`  ${commit.name}: ${problem}`];
  });
  if (problems.length === 0) {
    process.stdout.write(`docs-with-code: ok (${String(commits.length)} commit(s))\n`);
    return 0;
  }
  process.stderr.write(
    `docs-with-code: write the documents with the code (docs/RULES.md rule 17).\n${problems.join('\n')}\n`,
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = main(process.argv.slice(2));
