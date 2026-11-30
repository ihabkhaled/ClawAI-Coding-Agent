import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  runCommandSpec: vi.fn(),
  rm: vi.fn(async () => undefined),
  mkdir: vi.fn(async () => undefined),
}));

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({
  runCommandSpec: mocks.runCommandSpec,
}));
vi.mock('node:fs/promises', () => ({ rm: mocks.rm, mkdir: mocks.mkdir }));

const { cloneGitMarketplace } = await import('../../src/infrastructure/plugin-git-clone');

const location = { kind: 'git' as const, url: 'https://git.example/m.git', ref: 'v1' };

const PUBLIC = { lookup: async () => ['93.184.216.34'] };

interface Spec {
  executable: string;
  arguments: string[];
  environment: Record<string, string>;
}

interface Git {
  /** What `ls-remote --get-url` answers: the URL after the user's rewrites. */
  rewritten?: string;
  /** The `http.proxy` of the user's own git config. */
  userProxy?: string;
  /** What git reports once the pinning proxy is passed with `-c`; the proxy itself by default. */
  verified?: string;
  queryExit?: number;
  clone?: { exitCode: number; timedOut: boolean };
}

const answer = (stdout: string, exitCode = stdout === '' ? 1 : 0) => ({
  stdout,
  exitCode,
  timedOut: false,
});

/** A git that answers the questions asked before a clone, and the clone itself. */
function git(behaviour: Git = {}): void {
  mocks.runCommandSpec.mockImplementation(async (spec: Spec) => {
    const args = spec.arguments;
    if (args.includes('--get-url')) return answer(behaviour.rewritten ?? args.at(-1) ?? '');
    if (args.includes('--get-urlmatch')) {
      const passed = args.find((value) => value.startsWith('http.proxy='))?.slice(11);
      if (passed !== undefined) return answer(behaviour.verified ?? passed);
      return answer(behaviour.userProxy ?? '', behaviour.queryExit);
    }
    if (args.includes('--get')) return answer('');
    return behaviour.clone ?? { exitCode: 0, timedOut: false };
  });
}

const calls = (): Spec[] => mocks.runCommandSpec.mock.calls.map((call) => call[0] as Spec);
const cloneCall = (): Spec | undefined => calls().find((spec) => spec.arguments.includes('clone'));

beforeEach(() => {
  vi.clearAllMocks();
  git();
});

describe('cloneGitMarketplace', () => {
  it('replaces the previous clone with a shallow, prompt-free, pinned clone', async () => {
    const target = await cloneGitMarketplace('/base', location, PUBLIC);

    expect(target.replaceAll('\\', '/')).toMatch(/^\/base\/[a-f0-9]{24}$/u);
    expect(mocks.rm).toHaveBeenCalledWith(target, { recursive: true, force: true });
    expect(mocks.mkdir).toHaveBeenCalledWith('/base', { recursive: true });
    const spec = cloneCall();
    expect(mocks.runCommandSpec.mock.calls.every((call) => call[1] === '/base')).toBe(true);
    expect(spec?.executable).toBe('git');
    expect(spec?.arguments).toContain('--depth');
    expect(spec?.arguments.slice(-2)).toEqual(['https://git.example/m.git', target]);
    expect(spec?.environment).toEqual({
      GIT_TERMINAL_PROMPT: '0',
      GIT_ALLOW_PROTOCOL: 'https',
      GIT_LFS_SKIP_SMUDGE: '1',
    });
    const proxy = /^http\.proxy=(http:\/\/127\.0\.0\.1:\d+)$/u.exec(
      spec?.arguments.find((value) => value.startsWith('http.proxy=')) ?? '',
    )?.[1];
    expect(proxy).toBeDefined();
    expect(spec?.arguments).toEqual(
      expect.arrayContaining([
        'http.followRedirects=false',
        `http.https://git.example/m.git.proxy=${String(proxy)}`,
        `remote.origin.proxy=${String(proxy)}`,
      ]),
    );
  });

  it('removes a failed or timed-out clone and reports the URL as unreachable', async () => {
    git({ clone: { exitCode: 128, timedOut: false } });
    await expect(cloneGitMarketplace('/base', location, PUBLIC)).rejects.toMatchObject({
      code: 'unreachable',
      detail: 'https://git.example/m.git',
    });
    git({ clone: { exitCode: 0, timedOut: true } });
    await expect(cloneGitMarketplace('/base', location, PUBLIC)).rejects.toMatchObject({
      code: 'unreachable',
    });
    expect(mocks.rm).toHaveBeenCalledTimes(4);
  });

  it('refuses a private host before git runs', async () => {
    await expect(
      cloneGitMarketplace('/base', { ...location, url: 'https://10.0.0.5/m.git' }, PUBLIC),
    ).rejects.toMatchObject({ code: 'invalid-source' });
    await expect(
      cloneGitMarketplace('/base', location, { lookup: async () => ['169.254.169.254'] }),
    ).rejects.toMatchObject({ code: 'invalid-source' });
    expect(mocks.runCommandSpec).not.toHaveBeenCalled();
    expect(mocks.rm).not.toHaveBeenCalled();
  });

  it.each<[string, Git]>([
    ['git would not use the pinning proxy', { verified: 'http://other.example:8080' }],
    ['the proxy configuration cannot be read', { queryExit: 128 }],
    ['git would leave https', { rewritten: 'ssh://git@git.example/m.git' }],
    ['a rewrite points inside the network', { rewritten: 'https://10.0.0.5/m.git' }],
  ])('does not clone when %s', async (_why, behaviour) => {
    git(behaviour);
    await expect(cloneGitMarketplace('/base', location, PUBLIC)).rejects.toMatchObject({
      code: 'invalid-source',
    });
    expect(cloneCall()).toBeUndefined();
    expect(mocks.rm).not.toHaveBeenCalled();
  });

  it("leaves the user's own git proxy in place, still without redirects", async () => {
    git({ userProxy: 'http://proxy.corp.example:3128' });
    await cloneGitMarketplace('/base', location, PUBLIC);
    const spec = cloneCall();
    expect(spec?.arguments.slice(0, 2)).toEqual(['-c', 'http.followRedirects=false']);
    expect(spec?.arguments.some((value) => value.includes('.proxy='))).toBe(false);
    expect(spec?.environment).toEqual({
      GIT_TERMINAL_PROMPT: '0',
      GIT_ALLOW_PROTOCOL: 'https',
    });
  });

  it('clones a private host when the user opted in, with git left as the user set it up', async () => {
    await cloneGitMarketplace(
      '/base',
      { ...location, url: 'https://git.intranet.local/m.git' },
      { allowPrivate: true },
    );
    expect(calls()).toHaveLength(1);
    expect(cloneCall()?.arguments).not.toContain('http.followRedirects=false');
    expect(cloneCall()?.environment).toEqual({ GIT_TERMINAL_PROMPT: '0' });
  });
});
