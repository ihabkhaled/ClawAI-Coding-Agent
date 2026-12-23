import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { convertImportFiles } from '../../src/core/agent-import/agent-import-convert';
import { convertMcpServer } from '../../src/core/agent-import/agent-import-mcp';
import { readTomlStrings, splitMarkdown } from '../../src/core/agent-import/agent-import-text';
import { runImportCli } from '../../src/headless/import-cli';
import { applyImport, planImport, undoImport } from '../../src/infrastructure/agent-import-apply';
import { readImportSources } from '../../src/infrastructure/agent-import-files';
import { fakeGenericToken, fakeOpenAiKey } from '../helpers/fake-secrets';

import type { ImportSourceFile } from '../../src/core/agent-import/agent-import.types';

/** The name the receipt of `root` is kept under, the way the code derives it. */
const receiptName = (root: string): string =>
  `import-receipt-${createHash('sha256').update(resolve(root)).digest('hex').slice(0, 24)}.json`;

const project = (path: string, content: string): ImportSourceFile => ({
  scope: 'project',
  path,
  content,
});

describe('reading other agents text files', () => {
  it('reads a header and the body, and ignores lines it does not understand', () => {
    const { header, body } = splitMarkdown(
      '---\nName: Review\ndescription: "Check it"\n  nested: x\n---\nDo it\n',
    );
    expect(header.get('name')).toBe('Review');
    expect(header.get('description')).toBe('Check it');
    expect(header.has('nested')).toBe(false);
    expect(body).toBe('Do it');
  });

  it('reads the prompt of a Gemini TOML file in single and multi-line form', () => {
    const fields = readTomlStrings(
      'description = "Say \\"hi\\""\nprompt = """\nLine one\nLine {{args}}\n"""\n[extra]\nprompt = "ignored"\n',
    );
    expect(fields.get('description')).toBe('Say "hi"');
    expect(fields.get('prompt')).toBe('Line one\nLine {{args}}\n');
  });

  it('refuses an unterminated string instead of guessing', () => {
    expect(readTomlStrings('prompt = """never closed\n').has('prompt')).toBe(false);
  });
});

describe('converting skills, commands and sub-agents', () => {
  it('turns a Claude skill into a skill file and says its tool list was not copied', () => {
    const scan = convertImportFiles([
      project(
        '.claude/skills/Deploy_Check/SKILL.md',
        '---\nname: Deploy_Check\ndescription: Check a deploy\nallowed-tools: Bash(rm:*)\n---\nLook at $ARGUMENTS\n',
      ),
    ]);
    const [item] = scan.candidates;
    expect(item?.name).toBe('deploy-check');
    expect(item?.target).toBe('.clawai/skills/deploy-check.md');
    expect(item?.notes).toEqual(['permissions-dropped']);
    expect(item?.write).toMatchObject({ kind: 'file', directory: 'skills' });
    const content = item?.write.kind === 'file' ? item.write.content : '';
    expect(content).toContain('name: deploy-check');
    expect(content).not.toContain('allowed-tools');
    expect(content).not.toContain('Bash');
  });

  it('turns a Claude command and a Gemini command into skills with the same placeholder', () => {
    const scan = convertImportFiles([
      project('.claude/commands/fix.md', 'Fix the bug in $ARGUMENTS'),
      project(
        '.gemini/commands/explain.toml',
        'description = "Explain"\nprompt = "Explain {{args}}"\n',
      ),
    ]);
    const bodies = scan.candidates.map((item) =>
      item.write.kind === 'file' ? item.write.content : '',
    );
    expect(scan.candidates.map((item) => item.name)).toEqual(['fix', 'explain']);
    expect(bodies[1]).toContain('Explain $ARGUMENTS');
  });

  it('does not import a command that runs shell commands', () => {
    const scan = convertImportFiles([
      project('.claude/commands/log.md', 'Recent changes:\n!`git log -5`\nSummarize them'),
      project('.gemini/commands/run.toml', 'prompt = "Run !{rm -rf build}"\n'),
    ]);
    expect(scan.candidates).toHaveLength(0);
    expect(scan.skipped.map((entry) => entry.code)).toEqual(['runs-shell', 'runs-shell']);
  });

  it('keeps only name, description and instructions of a sub-agent', () => {
    const scan = convertImportFiles([
      project(
        '.claude/agents/reviewer.md',
        '---\nname: reviewer\ndescription: Reviews code\ntools: Read, Bash\nmodel: opus\npermissionMode: bypassPermissions\n---\nBe strict.\n',
      ),
    ]);
    const [item] = scan.candidates;
    const content = item?.write.kind === 'file' ? item.write.content : '';
    expect(content).toBe('---\nname: reviewer\ndescription: Reviews code\n---\nBe strict.\n');
    expect(item?.notes).toEqual(['permissions-dropped']);
  });

  it('lists hooks and never imports them', () => {
    const scan = convertImportFiles([
      project(
        '.claude/settings.json',
        JSON.stringify({
          hooks: { PreToolUse: [{ matcher: '*' }] },
          permissions: { allow: ['Bash'] },
        }),
      ),
    ]);
    expect(scan.hookFiles).toEqual(['.claude/settings.json']);
    expect(scan.candidates).toHaveLength(0);
  });

  it('ignores a path it does not know and a user sub-agent', () => {
    const scan = convertImportFiles([
      project('notes/readme.md', 'x'),
      {
        scope: 'user',
        path: '.claude/agents/a.md',
        content: '---\nname: a\ndescription: d\n---\nbody',
      },
    ]);
    expect(scan.candidates).toHaveLength(0);
  });
});

describe('converting MCP servers', () => {
  it('copies the name of a secret environment variable, never its value', () => {
    const secret = fakeGenericToken();
    const result = convertMcpServer({
      command: 'npx',
      args: ['-y', 'some-server'],
      env: { API_TOKEN: secret, LOG_LEVEL: 'debug' },
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(result).toMatchObject({
      entry: {
        env: { LOG_LEVEL: 'debug' },
        credential: { placement: { in: 'env', name: 'API_TOKEN' } },
      },
      notes: ['secrets-dropped'],
    });
  });

  it('drops a secret-shaped value even under an innocent name', () => {
    const value = fakeOpenAiKey();
    const result = convertMcpServer({ command: 'x', env: { REGION: value } });
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it('turns an Authorization header into a sign-in marker without the value', () => {
    const secret = fakeGenericToken();
    const result = convertMcpServer({
      type: 'http',
      url: 'https://mcp.example.com/mcp',
      headers: { Authorization: `Bearer ${secret}`, 'X-Team': 'blue' },
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(result).toMatchObject({
      entry: {
        type: 'http',
        headers: { 'X-Team': 'blue' },
        credential: { placement: { in: 'bearer' } },
      },
    });
  });

  it('refuses a secret in the command line or the address', () => {
    expect(convertMcpServer({ command: 'x', args: ['--api-key', 'abc'] })).toEqual({
      skip: 'secret-in-command',
    });
    expect(convertMcpServer({ command: 'x', args: [`--token=${fakeGenericToken()}`] })).toEqual({
      skip: 'secret-in-command',
    });
    expect(convertMcpServer({ type: 'http', url: 'https://a.example.com/mcp?api_key=1' })).toEqual({
      skip: 'secret-in-command',
    });
  });

  it('keeps a long package name, which is not a secret', () => {
    expect(
      convertMcpServer({
        command: 'npx',
        args: ['-y', '@scope/server-sequential-thinking-extended'],
      }),
    ).toHaveProperty('entry');
  });

  it('refuses plain http to a remote host, other transports and bad shapes', () => {
    expect(convertMcpServer({ type: 'http', url: 'http://remote.example.com/mcp' })).toEqual({
      skip: 'invalid',
    });
    expect(convertMcpServer({ type: 'sse', url: 'https://a.example.com/sse' })).toEqual({
      skip: 'unsupported',
    });
    expect(convertMcpServer({ command: 7 })).toEqual({ skip: 'invalid' });
    expect(convertMcpServer('x')).toEqual({ skip: 'invalid' });
  });

  it('reads the servers of a project file and skips bad names', () => {
    const scan = convertImportFiles([
      project(
        '.mcp.json',
        JSON.stringify({
          mcpServers: {
            docs: { type: 'http', url: 'https://d.example.com/mcp' },
            '../x': { command: 'y' },
          },
        }),
      ),
      project('.mcp.json', '{broken'),
    ]);
    expect(scan.candidates.map((item) => item.name)).toEqual(['docs']);
    expect(scan.candidates[0]?.target).toBe('.clawai/mcp.json');
    expect(scan.skipped).toHaveLength(2);
  });
});

describe('reading, writing and undoing on disk', () => {
  let root = '';
  let receipts = '';
  const place = () => ({ projectRoot: root, receiptDir: receipts });
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'clawai-import-'));
    receipts = await mkdtemp(join(tmpdir(), 'clawai-receipts-'));
    await mkdir(join(root, '.claude', 'skills', 'audit'), { recursive: true });
    await mkdir(join(root, '.claude', 'commands'), { recursive: true });
    await writeFile(
      join(root, '.claude', 'skills', 'audit', 'SKILL.md'),
      '---\ndescription: Audit\n---\nAudit it',
    );
    await writeFile(join(root, '.claude', 'commands', 'fix.md'), 'Fix it');
    await writeFile(
      join(root, '.mcp.json'),
      JSON.stringify({ mcpServers: { docs: { type: 'http', url: 'https://d.example.com/mcp' } } }),
    );
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(receipts, { recursive: true, force: true });
  });

  async function scanRoot() {
    return convertImportFiles(await readImportSources(place()));
  }

  it('finds files, writes only what is chosen and undoes exactly that', async () => {
    const scan = await scanRoot();
    const plan = await planImport(scan.candidates, place());
    expect(plan.every((item) => !item.clash)).toBe(true);
    const chosen = plan.filter((item) => item.candidate.name !== 'fix');
    const outcome = await applyImport(chosen, 'skip', place());
    expect(outcome).toEqual({ written: 2, skipped: 0 });
    expect(await readFile(join(root, '.clawai', 'skills', 'audit.md'), 'utf8')).toContain(
      'name: audit',
    );
    await expect(readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).rejects.toThrow();
    expect(JSON.parse(await readFile(join(root, '.clawai', 'mcp.json'), 'utf8'))).toHaveProperty(
      'mcpServers.docs',
    );
    const undone = await undoImport(place());
    expect(undone).toEqual({ removed: 2, kept: 0 });
    await expect(readFile(join(root, '.clawai', 'mcp.json'), 'utf8')).rejects.toThrow();
    await expect(readFile(join(root, '.clawai', 'skills', 'audit.md'), 'utf8')).rejects.toThrow();
  });

  it('never overwrites: a clash is skipped, or kept beside under a new name', async () => {
    await mkdir(join(root, '.clawai', 'skills'), { recursive: true });
    await writeFile(join(root, '.clawai', 'skills', 'fix.md'), 'mine');
    const plan = await planImport((await scanRoot()).candidates, place());
    const fix = plan.filter((item) => item.candidate.name === 'fix');
    expect(fix[0]?.clash).toBe(true);
    expect(await applyImport(fix, 'skip', place())).toEqual({
      written: 0,
      skipped: 1,
    });
    expect(await readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).toBe('mine');
    expect(await applyImport(fix, 'rename', place())).toEqual({
      written: 1,
      skipped: 0,
    });
    expect(await readFile(join(root, '.clawai', 'skills', 'fix-imported.md'), 'utf8')).toContain(
      'name: fix-imported',
    );
    expect(await readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).toBe('mine');
  });

  it('leaves a server and a file the user changed after the import', async () => {
    const plan = await planImport((await scanRoot()).candidates, place());
    await applyImport(plan, 'skip', place());
    await writeFile(join(root, '.clawai', 'skills', 'fix.md'), 'edited by hand');
    const undone = await undoImport(place());
    expect(undone.kept).toBe(1);
    expect(await readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).toBe(
      'edited by hand',
    );
  });

  it('does not touch an unreadable .clawai/mcp.json', async () => {
    await mkdir(join(root, '.clawai'), { recursive: true });
    await writeFile(join(root, '.clawai', 'mcp.json'), '{broken');
    const plan = await planImport((await scanRoot()).candidates, place());
    const mcp = plan.filter((item) => item.candidate.kind === 'mcp-server');
    expect(await applyImport(mcp, 'skip', place())).toEqual({
      written: 0,
      skipped: 1,
    });
    expect(await readFile(join(root, '.clawai', 'mcp.json'), 'utf8')).toBe('{broken');
  });

  it('ignores a receipt that names a path outside the skills folder', async () => {
    await writeFile(join(root, 'victim.md'), 'keep');
    await writeFile(
      join(receipts, receiptName(root)),
      JSON.stringify({
        version: 1,
        files: [
          {
            area: 'project',
            directory: 'skills',
            fileName: '../../victim.md',
            sha256: 'a'.repeat(64),
          },
        ],
        mcp: [],
      }),
    );
    expect(await undoImport(place())).toEqual({ removed: 0, kept: 0 });
    expect(await readFile(join(root, 'victim.md'), 'utf8')).toBe('keep');
  });

  it('does not read through a link or a file over the bound', async () => {
    await writeFile(join(root, '.claude', 'commands', 'big.md'), 'x'.repeat(70_000));
    const outside = await mkdtemp(join(tmpdir(), 'clawai-outside-'));
    await writeFile(join(outside, 'secret.md'), 'outside');
    try {
      await symlink(join(outside, 'secret.md'), join(root, '.claude', 'commands', 'link.md'));
    } catch {
      // A machine that cannot make links has nothing to test here.
    }
    const names = (await scanRoot()).candidates.map((item) => item.name);
    expect(names).not.toContain('big');
    expect(names).not.toContain('link');
    await rm(outside, { recursive: true, force: true });
  });
});

describe('the clawai import command', () => {
  let root = '';
  let receipts = '';
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'clawai-import-cli-'));
    receipts = await mkdtemp(join(tmpdir(), 'clawai-receipts-'));
    await mkdir(join(root, '.claude', 'commands'), { recursive: true });
    await writeFile(join(root, '.claude', 'commands', 'fix.md'), 'Fix it');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(receipts, { recursive: true, force: true });
  });

  function io() {
    const out: string[] = [];
    const err: string[] = [];
    return {
      out,
      err,
      port: { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) },
    };
  }

  it('is a dry run by default and writes nothing', async () => {
    const { out, port } = io();
    expect(await runImportCli([], port, { cwd: root, receiptDir: receipts })).toBe(0);
    expect(out.join('')).toContain('Dry run');
    await expect(readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).rejects.toThrow();
  });

  it('writes with --apply and takes it back with --undo', async () => {
    const { port } = io();
    await runImportCli(['--apply'], port, { cwd: root, receiptDir: receipts });
    expect(await readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).toContain('Fix it');
    await runImportCli(['--undo'], port, { cwd: root, receiptDir: receipts });
    await expect(readFile(join(root, '.clawai', 'skills', 'fix.md'), 'utf8')).rejects.toThrow();
  });

  it('refuses an unknown option', async () => {
    const { err, port } = io();
    expect(await runImportCli(['--force'], port, { cwd: root, receiptDir: receipts })).toBe(2);
    expect(err.join('')).toContain('Unknown or incomplete option');
  });
});
