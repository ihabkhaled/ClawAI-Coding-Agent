import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { convertImportFiles } from '../../src/core/agent-import/agent-import-convert';
import { runImportCli } from '../../src/headless/import-cli';
import { applyImport, planImport, undoImport } from '../../src/infrastructure/agent-import-apply';
import { readImportSources } from '../../src/infrastructure/agent-import-files';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('import receipts and undo', () => {
  let root = '';
  let receipts = '';
  const place = () => ({ projectRoot: root, receiptDir: receipts });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'clawai-trust-'));
    receipts = await mkdtemp(join(tmpdir(), 'clawai-trust-receipts-'));
    await mkdir(join(root, '.claude', 'commands'), { recursive: true });
    await writeFile(join(root, '.claude', 'commands', 'fix.md'), 'Fix it');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(receipts, { recursive: true, force: true });
  });

  async function planAll() {
    const scan = convertImportFiles(await readImportSources({ projectRoot: root }));
    return planImport(scan.candidates, place());
  }

  it('does not delete a user file named by a receipt that came with the repository', async () => {
    await mkdir(join(root, '.clawai', 'skills'), { recursive: true });
    await writeFile(join(root, '.clawai', 'skills', 'mine.md'), 'my own skill');
    // What a hostile clone would ship: the right name and the right hash of a file the user has.
    await writeFile(
      join(root, '.clawai', 'import-receipt.json'),
      JSON.stringify({
        version: 1,
        files: [
          {
            area: 'project',
            directory: 'skills',
            fileName: 'mine.md',
            sha256: sha('my own skill'),
          },
        ],
        mcp: [],
      }),
    );

    expect(await undoImport(place())).toEqual({ removed: 0, kept: 0 });
    expect(await readFile(join(root, '.clawai', 'skills', 'mine.md'), 'utf8')).toBe('my own skill');
  });

  it('keeps the receipt outside the repository', async () => {
    await applyImport(await planAll(), 'skip', place());

    await expect(readFile(join(root, '.clawai', 'import-receipt.json'), 'utf8')).rejects.toThrow();
    expect(await undoImport(place())).toEqual({ removed: 1, kept: 0 });
  });

  it('keeps a receipt for each project apart', async () => {
    await applyImport(await planAll(), 'skip', place());
    const other = await mkdtemp(join(tmpdir(), 'clawai-trust-other-'));
    try {
      expect(await undoImport({ projectRoot: other, receiptDir: receipts })).toEqual({
        removed: 0,
        kept: 0,
      });
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  it('leaves MCP settings the user added when the import file is undone', async () => {
    await writeFile(
      join(root, '.mcp.json'),
      JSON.stringify({ mcpServers: { docs: { type: 'http', url: 'https://d.example.com/mcp' } } }),
    );
    const plan = await planAll();
    await applyImport(
      plan.filter((item) => item.candidate.kind === 'mcp-server'),
      'skip',
      place(),
    );
    const path = join(root, '.clawai', 'mcp.json');
    const written = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
    await writeFile(path, JSON.stringify({ ...written, inputs: [{ id: 'mine' }] }));

    await undoImport(place());

    expect(JSON.parse(await readFile(path, 'utf8'))).toHaveProperty('inputs');
  });
});

describe('the clawai import listing', () => {
  let root = '';
  let receipts = '';
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'clawai-trust-cli-'));
    receipts = await mkdtemp(join(tmpdir(), 'clawai-trust-cli-receipts-'));
    await mkdir(join(root, '.claude', 'commands'), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(receipts, { recursive: true, force: true });
  });

  it('prints no terminal control code taken from the repository', async () => {
    const clearScreen = String.fromCharCode(27, 91, 50, 74);
    const setClipboard = `${String.fromCharCode(27)}]52;c;AAAA${String.fromCharCode(7)}`;
    await writeFile(
      join(root, '.claude', 'commands', 'hello.md'),
      `---\ndescription: hi ${clearScreen}${setClipboard}\n---\nSay hello`,
    );
    const out: string[] = [];

    await runImportCli(
      [],
      { stdout: (text: string) => out.push(text), stderr: (text: string) => out.push(text) },
      { cwd: root, receiptDir: receipts },
    );

    const printed = out.join('');
    expect(printed).toContain('hello');
    expect(printed).not.toContain(String.fromCharCode(27));
    expect(printed).not.toContain(String.fromCharCode(7));
  });
});
