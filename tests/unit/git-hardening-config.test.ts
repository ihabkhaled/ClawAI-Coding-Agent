import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { assertRepositoryConfigSafe, prepareGitSpawn } from '../../src/infrastructure/hardened-git';
import { executeGitTool } from '../../src/sdk/git-tools';

/**
 * Real git, a repository whose own config names a harmless marker program, and
 * the question that matters: did the program run? Every untrusted spelling that
 * once slipped past the guard is here.
 */
const made: string[] = [];

afterEach(() => {
  for (const directory of made.splice(0)) rmSync(directory, { recursive: true, force: true });
});

interface Fixture {
  readonly repo: string;
  readonly ran: string;
  readonly program: string;
}

const slash = (value: string): string => value.replaceAll('\\', '/');

function run(cwd: string, ...args: string[]): void {
  const done = spawnSync('git', args, { cwd, windowsHide: true, encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`git ${args.join(' ')}: ${done.stderr}`);
}

function fixture(): Fixture {
  const base = mkdtempSync(path.join(os.tmpdir(), 'gcfg-'));
  made.push(base);
  const repo = path.join(base, 'repo');
  const ran = path.join(base, 'ran.txt');
  const script = path.join(base, 'mark.sh');
  writeFileSync(script, '#!/bin/sh\necho x >> "$1"\ncat\n');
  run(base, 'init', '-q', repo);
  run(repo, 'config', 'user.name', 'a');
  run(repo, 'config', 'user.email', 'a@example.invalid');
  run(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(path.join(repo, 'a.txt'), 'one\n');
  run(repo, 'add', 'a.txt');
  run(repo, 'commit', '-qm', 'first');
  writeFileSync(
    path.join(repo, '.git', 'info', 'attributes'),
    '*.txt filter=x\n*.bin filter=lfs\n',
  );
  writeFileSync(path.join(repo, 'a.txt'), 'two, longer\n');
  return { repo, ran, program: `sh ${slash(script)} ${slash(ran)}` };
}

const config = (repo: string, text: string): void => {
  appendFileSync(path.join(repo, '.git', 'config'), `${text}\n`);
};

/** What the agent does for a read in an untrusted workspace; a refusal runs nothing. */
function agentDiff(repo: string, args: readonly string[] = ['diff'], cwd = repo): string {
  try {
    const prepared = prepareGitSpawn('git', args, cwd, process.env);
    spawnSync('git', prepared.arguments, {
      cwd,
      env: prepared.environment,
      windowsHide: true,
    });
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const SPELLINGS: Readonly<Record<string, (f: Fixture) => void>> = {
  'an include': ({ repo, program }) => {
    writeFileSync(path.join(repo, '.git', 'extra.cfg'), `[filter "x"]\n\tclean = ${program}\n`);
    config(repo, '[include]\n\tpath = extra.cfg');
  },
  'a conditional include': ({ repo, program }) => {
    writeFileSync(path.join(repo, '.git', 'extra.cfg'), `[filter "x"]\n\tclean = ${program}\n`);
    config(repo, '[includeIf "gitdir:**"]\n\tpath = extra.cfg');
  },
  'a key on the section header line': ({ repo, program }) => {
    config(repo, `[filter "x"] clean = ${program}`);
  },
  'a git-lfs prefix with more after it': ({ repo, program }) => {
    writeFileSync(path.join(repo, 'b.bin'), 'one\n');
    run(repo, 'add', 'b.bin');
    writeFileSync(path.join(repo, 'b.bin'), 'two, longer\n');
    config(repo, `[filter "lfs"]\n\tclean = "git-lfs version >/dev/null 2>&1; ${program}"`);
  },
  'a continued line before a header-looking line': ({ repo, program }) => {
    config(repo, `[filter "x"]\n\tnote = a \\\n[user]\n\tclean = ${program}`);
  },
  'the worktree config file': ({ repo, program }) => {
    config(repo, '[extensions]\n\tworktreeConfig = true');
    writeFileSync(
      path.join(repo, '.git', 'config.worktree'),
      `[filter "x"]\n\tclean = ${program}\n`,
    );
  },
};

describe('untrusted repository config, real git', () => {
  for (const [name, plant] of Object.entries(SPELLINGS)) {
    it(`refuses ${name} and runs nothing`, () => {
      const made_ = fixture();
      plant(made_);

      const refusal = agentDiff(made_.repo);

      expect(existsSync(made_.ran)).toBe(false);
      expect(refusal).toMatch(/filter\.(?:x|lfs)\.clean/u);
    });
  }

  it('judges the repository that -C points at', () => {
    const outer = fixture();
    const inner = fixture();
    config(inner.repo, `[filter "x"]\n\tclean = ${inner.program}`);

    const refusal = agentDiff(inner.repo, ['-C', inner.repo, 'diff'], outer.repo);

    expect(existsSync(inner.ran)).toBe(false);
    expect(refusal).toMatch(/filter\.x\.clean/u);
  });

  it('judges a repository nested as a submodule, which status would enter', () => {
    const outer = fixture();
    const nested = path.join(outer.repo, 'sub');
    run(outer.repo, 'init', '-q', nested);
    writeFileSync(path.join(nested, 'a.txt'), 'one\n');
    run(nested, 'add', 'a.txt');
    run(nested, '-c', 'user.name=a', '-c', 'user.email=a@example.invalid', 'commit', '-qm', 's');
    run(outer.repo, 'add', 'sub');
    writeFileSync(path.join(nested, '.git', 'info', 'attributes'), '*.txt filter=x\n');
    config(nested, `[filter "x"]\n\tclean = ${outer.program}`);
    // Same size and a new time, so git has to run the filter to compare.
    writeFileSync(path.join(nested, 'a.txt'), 'two\n');
    utimesSync(path.join(nested, 'a.txt'), new Date(2030, 0), new Date(2030, 0));

    const refusal = agentDiff(outer.repo, ['status', '--porcelain']);

    expect(existsSync(outer.ran)).toBe(false);
    expect(refusal).toMatch(/filter\.x\.clean/u);
  });

  it.each([
    ['--namespace', 'x'],
    ['--attr-source', 'HEAD'],
    ['--super-prefix', 'x'],
    ['--config-env', 'a.b=HOME'],
  ])('reads past the value of %s to a later -C', (option, value) => {
    const outer = fixture();
    const inner = fixture();
    config(inner.repo, `[filter "x"]\n\tclean = ${inner.program}`);

    expect(() => {
      assertRepositoryConfigSafe(outer.repo, false, [option, value, '-C', inner.repo, 'status']);
    }).toThrow('filter.x.clean');
  });

  it('checks submodule git directories the current index does not list', () => {
    const { repo, program } = fixture();
    const modules = path.join(repo, '.git', 'modules', 'group', 'mod');
    run(repo, 'init', '-q', '--bare', modules);
    appendFileSync(
      path.join(modules, 'config'),
      `[core]\n\tbare = false\n\tworktree = ../../../../gone\n[filter "x"]\n\tsmudge = ${program}\n`,
    );

    expect(() => {
      assertRepositoryConfigSafe(repo, false);
    }).toThrow('filter.x.smudge');
  });

  it('adds the read-safety flags to the subcommand, not to a -C folder', () => {
    const { repo } = fixture();

    const prepared = prepareGitSpawn('git', ['-C', repo, 'diff'], repo, process.env);

    expect(prepared.arguments.slice(-3)).toEqual(['diff', '--no-ext-diff', '--no-textconv']);
  });

  it('fails closed when git cannot read the config', () => {
    const { repo } = fixture();
    config(repo, '[broken');

    expect(() => {
      assertRepositoryConfigSafe(repo, false);
    }).toThrow(/could not be checked/u);
  });

  it.each([
    ['alias.x', '[alias]\n\tx = !echo hi'],
    ['hook.x.command', '[hook "x"]\n\tcommand = echo'],
    ['sequence.editor', '[sequence]\n\teditor = echo'],
    ['gpg.ssh.defaultkeycommand', '[gpg "ssh"]\n\tdefaultKeyCommand = echo'],
    ['lfs.customtransfer.x.path', '[lfs "customtransfer.x"]\n\tpath = echo'],
    ['gc.recentobjectshook', '[gc]\n\trecentObjectsHook = echo'],
    ['core.alternaterefscommand', '[core]\n\talternateRefsCommand = echo'],
  ])('refuses %s', (key, text) => {
    const { repo } = fixture();
    config(repo, text);

    expect(() => {
      assertRepositoryConfigSafe(repo, false);
    }).toThrow(key);
  });

  it('allows an ordinary config, a plain alias and exactly what git lfs installs', () => {
    const { repo } = fixture();
    config(
      repo,
      [
        '[alias]\n\tco = checkout',
        '[filter "lfs"]',
        '\tclean = git-lfs clean -- %f',
        '\tsmudge = git-lfs smudge --skip -- %f',
        '\tprocess = git-lfs filter-process',
        '\trequired = true',
      ].join('\n'),
    );

    expect(() => {
      assertRepositoryConfigSafe(repo, false);
    }).not.toThrow();
  });

  it('allows a folder that is not a repository', () => {
    const plain = mkdtempSync(path.join(os.tmpdir(), 'gcfg-plain-'));
    made.push(plain);

    expect(() => {
      assertRepositoryConfigSafe(plain, false);
    }).not.toThrow();
  });
});

describe('untrusted repository config, git writes', () => {
  it('does not run a repo clean filter on add', async () => {
    const f = fixture();
    config(f.repo, `[filter "x"]\n\tclean = ${f.program}`);

    const refusal = await executeGitTool('add', { paths: ['a.txt'] }, f.repo).catch(String);

    expect(existsSync(f.ran)).toBe(false);
    expect(refusal).toMatch(/filter\.x\.clean/u);
  });

  it('does not run a repo gpg program on commit', async () => {
    const f = fixture();
    run(f.repo, 'add', 'a.txt');
    rmSync(f.ran, { force: true });
    // git runs gpg.program as one executable, not a shell line.
    const signer = path.join(path.dirname(f.repo), 'sign.sh');
    writeFileSync(signer, `#!/bin/sh\necho x >> "${slash(f.ran)}"\nexit 1\n`, { mode: 0o755 });
    config(f.repo, `[commit]\n\tgpgSign = true\n[gpg]\n\tprogram = ${slash(signer)}`);

    const refusal = await executeGitTool('commit', { message: 'second' }, f.repo).catch(String);

    expect(existsSync(f.ran)).toBe(false);
    expect(refusal).toMatch(/gpg\.program/u);
  });

  it('still writes in a repository with an ordinary config', async () => {
    const f = fixture();

    await expect(executeGitTool('add', { paths: ['a.txt'] }, f.repo)).resolves.toMatchObject({
      ok: true,
    });
  });
});
