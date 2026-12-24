import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';

import type { PromptFileReaders } from '../../src/headless/headless-args-prompt-file.types';

let dir = '';

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clawai-prompt-file-'));
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function write(name: string, content: string | Uint8Array): string {
  const target = path.join(dir, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

/** Readers that never touch the real standard input. */
function stdin(text: string | undefined, tty = false): PromptFileReaders {
  return {
    readFile: () => ({ failure: 'unreadable' }),
    readStdin: () => new TextEncoder().encode(text ?? ''),
    stdinIsTty: () => tty,
  };
}

function parse(argv: string[], readers?: PromptFileReaders) {
  return parseHeadlessArgs(argv, {}, dir, readers);
}

function promptOf(argv: string[], readers?: PromptFileReaders): string {
  const parsed = parse(argv, readers);
  if (parsed.kind !== 'run') throw new Error(`expected a run, got ${JSON.stringify(parsed)}`);
  return parsed.invocation.prompt;
}

function usageOf(argv: string[], readers?: PromptFileReaders): string {
  const parsed = parse(argv, readers);
  if (parsed.kind !== 'usage') throw new Error(`expected usage, got ${parsed.kind}`);
  return parsed.message;
}

describe('--prompt-file', () => {
  it('reads the task from a file', () => {
    const file = write('task.md', 'Rename the helper and run the tests.');

    expect(promptOf(['--prompt-file', file])).toBe('Rename the helper and run the tests.');
  });

  it('reads a task of 100,000 characters whole', () => {
    const task = 'abcdefghij'.repeat(10_000);
    const file = write('long.md', task);

    const prompt = promptOf(['--prompt-file', file]);

    expect(prompt).toHaveLength(100_000);
    expect(prompt).toBe(task);
  });

  it('accepts a file of exactly the limit', () => {
    const file = write('limit.md', 'a'.repeat(200_000));

    expect(promptOf(['--prompt-file', file])).toHaveLength(200_000);
  });

  it('drops a leading byte order mark and keeps the CRLF line ends', () => {
    const body = new TextEncoder().encode('first line\r\nsecond line\r\n');
    const file = write('bom.md', Uint8Array.from([0xef, 0xbb, 0xbf, ...body]));

    expect(promptOf(['--prompt-file', file])).toBe('first line\r\nsecond line\r\n');
  });

  it('resolves a relative path against the working directory', () => {
    write(path.join('nested', 'relative.md'), 'from a nested folder');

    expect(promptOf(['--prompt-file', path.join('nested', 'relative.md')])).toBe(
      'from a nested folder',
    );
  });

  it('keeps the other flags working beside it', () => {
    const file = write('beside.md', 'the task');
    const parsed = parse(['--prompt-file', file, '--max-turns', '3']);

    expect(parsed).toMatchObject({
      kind: 'run',
      invocation: { prompt: 'the task', maxTurns: 3 },
    });
  });

  it('names a missing file by its name and the reason', () => {
    const message = usageOf(['--prompt-file', 'missing-task.md']);

    expect(message).toBe('--prompt-file missing-task.md could not be read: not found.');
  });

  it('does not print the directory of a missing file', () => {
    expect(usageOf(['--prompt-file', path.join(dir, 'nope', 'gone.md')])).not.toContain(dir);
  });

  it('refuses an empty file', () => {
    const file = write('empty.md', '');

    expect(usageOf(['--prompt-file', file])).toBe('--prompt-file empty.md is empty.');
  });

  it('refuses a file of only whitespace', () => {
    const file = write('blank.md', ' \r\n\t \n');

    expect(usageOf(['--prompt-file', file])).toBe('--prompt-file blank.md is empty.');
  });

  it('refuses a file that holds only a byte order mark', () => {
    const file = write('bom-only.md', Uint8Array.from([0xef, 0xbb, 0xbf]));

    expect(usageOf(['--prompt-file', file])).toBe('--prompt-file bom-only.md is empty.');
  });

  it('refuses a directory', () => {
    fs.mkdirSync(path.join(dir, 'a-folder'), { recursive: true });

    expect(usageOf(['--prompt-file', 'a-folder'])).toBe(
      '--prompt-file a-folder could not be read: not a file.',
    );
  });

  it('refuses a file over the limit and names the limit', () => {
    const file = write('huge.md', 'a'.repeat(200_001));

    expect(usageOf(['--prompt-file', file])).toBe(
      '--prompt-file huge.md is larger than 200000 bytes.',
    );
  });

  it('refuses bytes that are not UTF-8, without printing them', () => {
    const file = write('latin.md', Uint8Array.from([0xc3, 0x28]));

    expect(usageOf(['--prompt-file', file])).toBe('--prompt-file latin.md is not valid UTF-8.');
  });

  it('cannot be combined with -p', () => {
    const file = write('both.md', 'the task');

    expect(usageOf(['-p', 'a task', '--prompt-file', file])).toBe(
      '--prompt-file cannot be combined with -p.',
    );
  });

  it('cannot be combined with --prompt, whichever comes first', () => {
    const file = write('both-long.md', 'the task');

    expect(usageOf(['--prompt-file', file, '--prompt', 'a task'])).toBe(
      '--prompt-file cannot be combined with -p.',
    );
  });

  it('needs a value', () => {
    expect(usageOf(['--prompt-file'])).toBe('--prompt-file needs a value.');
  });

  it('reads standard input for "-"', () => {
    expect(promptOf(['--prompt-file', '-'], stdin('Summarise the change log.\n'))).toBe(
      'Summarise the change log.\n',
    );
  });

  it('refuses "-" on a terminal', () => {
    expect(usageOf(['--prompt-file', '-'], stdin(undefined, true))).toBe(
      '--prompt-file - needs the task piped into standard input.',
    );
  });

  it('refuses an empty standard input', () => {
    expect(usageOf(['--prompt-file', '-'], stdin('  \n'))).toBe('--prompt-file - is empty.');
  });

  it('refuses standard input over the limit', () => {
    expect(usageOf(['--prompt-file', '-'], stdin('a'.repeat(200_001)))).toBe(
      '--prompt-file - is larger than 200000 bytes.',
    );
  });

  it('reports a standard input that cannot be read', () => {
    const failing: PromptFileReaders = {
      ...stdin(undefined),
      readStdin: () => {
        throw new Error('closed');
      },
    };

    expect(usageOf(['--prompt-file', '-'], failing)).toBe(
      '--prompt-file - could not be read: standard input is unreadable.',
    );
  });

  it('asks for either flag when both are missing', () => {
    expect(usageOf([])).toBe('A prompt is required: -p "<task>" or --prompt-file <file>.');
  });
});
