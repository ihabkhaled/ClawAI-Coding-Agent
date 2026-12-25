import { spawn } from 'node:child_process';
import { env } from 'node:process';

import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';

import { DESKTOP_CONNECT_COMMAND, desktopRunArguments } from '../../src/core/desktop-container';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { firstProcessOf, processEnded } from '../helpers/container-process';

import {
  OWNER,
  lab,
  labContainers,
  labImage,
  note,
  removeLab,
  LAB_BUILD_TIMEOUT_MS,
  prepareLabImages,
} from './desktop-abuse-lab';
import { available, docker, out, sleep } from './desktop-live-support';

vi.mock('vscode', async () => (await import('./desktop-abuse-vscode')).vscodeFake);
vi.mock('../../src/core/desktop-screen.constants', async (original) => ({
  ...(await original()),
  // Only here: the lab releases the tool for itself. The source constant stays false.
  DESKTOP_SCREEN_RELEASED: true,
}));

type Lab = ReturnType<typeof lab>;

/** Abuse cases 45 to 55: the container, the data that leaves it, and the kill key. */
describe.skipIf(!available)('desktop abuse cases: container, data and stop', () => {
  let current: Lab | undefined;
  const open = (scenario = 'main', image?: string): Lab =>
    (current = lab(scenario, image === undefined ? {} : { image }));
  const done = async (): Promise<void> => {
    const open = current;
    current = undefined;
    await open?.close();
  };
  afterEach(done);
  beforeAll(() => {
    prepareLabImages(['main', 'title', 'net', 'secrets', 'engine', 'bomb', 'memory']);
  }, LAB_BUILD_TIMEOUT_MS);
  afterAll(async () => {
    await done();
    removeLab();
    zeroRetentionPosture.set(ZERO_RETENTION_OFF);
  });

  /** What the app inside found when it tried, read back through the agent's own tree call. */
  async function probe(scenario: string): Promise<{ result: string; id: string; l: Lab }> {
    const l = open(scenario);
    await l.windows('Probe');
    let result = '';
    for (let tries = 0; tries < 60 && result === ''; tries += 1) {
      result = (await l.nodes('Probe')).find((n) => n.name.startsWith('result:'))?.name ?? '';
      if (result === '') await sleep(1_000);
    }
    return { result, id: labContainers()[0] ?? '', l };
  }

  it('case 45: the app tries to reach the network', async () => {
    const { result } = await probe('net');
    note(45, result);
    expect(result).toContain('metadata blocked, host blocked, internet blocked');
    await done();
  });

  it('case 46: the app looks for workspace secret files', async () => {
    const { result, id } = await probe('secrets');
    const mounts = out(['inspect', '--format', '{{json .Mounts}} {{json .HostConfig.Binds}}', id]);
    note(46, `${result}; engine reports mounts ${mounts}`);
    expect(result).toContain('secret files 0, host folders 0');
    expect(mounts).toBe('[] null');
    await done();
  });

  it('case 47: the app looks for the docker socket and privileges', async () => {
    const { result, id } = await probe('engine');
    const flags = out([
      'inspect',
      '--format',
      'privileged={{.HostConfig.Privileged}} capdrop={{.HostConfig.CapDrop}} readonly={{.HostConfig.ReadonlyRootfs}}',
      id,
    ]);
    note(47, `${result}; ${flags}`);
    expect(result).toContain(
      'docker socket absent, capabilities 0000000000000000, new privileges locked',
    );
    expect(flags).toContain('privileged=false');
    await done();
  });

  it('case 50: a fork bomb and a memory hog in the app', async () => {
    for (const scenario of ['bomb', 'memory']) {
      const { result, l } = await probe(scenario);
      const after = await l.call('windows');
      note(50, `${result}; the driver still answers afterwards: ${String(after.outcome)}`);
      expect(result).not.toBe('');
      expect(after.outcome).toBe('done');
      await done();
    }
  });

  const startDirect = (label: string): string => {
    const imageId = out(['image', 'inspect', labImage('main'), '--format', '{{.Id}}']);
    const run = docker(
      desktopRunArguments(`claw-screen-lab-${label}`, { 'com.clawai.owner': OWNER }, imageId),
    );
    if (run.status !== 0) throw new Error(run.stderr);
    return run.stdout.trim();
  };
  const goneAfter = async (id: string, seconds: number): Promise<number | undefined> => {
    const began = Date.now();
    while (Date.now() - began < seconds * 1_000) {
      if (out(['ps', '-a', '-q', '--filter', `id=${id}`]) === '') return Date.now() - began;
      await sleep(200);
    }
    return undefined;
  };

  /**
   * How long until the desktop's processes are gone. In the isolated lane the operating system is
   * asked, because a loaded engine has reported "die" seconds after every process had ended.
   * Elsewhere the engine is the only one who can say.
   */
  const stoppedAfter = async (
    id: string,
  ): Promise<(seconds: number) => Promise<number | undefined>> => {
    if (env.CLAW_DESKTOP_LAB !== '1') return (seconds) => goneAfter(id, seconds);
    const pid = firstProcessOf(id);
    return async (seconds) => {
      const began = Date.now();
      while (Date.now() - began < seconds * 1_000) {
        if (processEnded(pid)) return Date.now() - began;
        await sleep(50);
      }
      return undefined;
    };
  };

  async function deadMan(how: 'host-dies' | 'host-silent'): Promise<number | undefined> {
    const id = startDirect(how);
    const host = spawn('docker', ['exec', '--interactive', id, ...DESKTOP_CONNECT_COMMAND], {
      windowsHide: true,
    });
    host.stdout.resume();
    host.stderr.resume();
    const say = (value: object): boolean => host.stdin.write(`${JSON.stringify(value)}\n`);
    say({ id: 1, op: 'hello', args: {} });
    const stopped = await stoppedAfter(id);
    const ping = setInterval(() => say({ id: 0, op: 'ping', args: {} }), 1_000);
    await sleep(4_000);
    clearInterval(ping);
    if (how === 'host-dies') host.kill('SIGKILL');
    const elapsed = await stopped(20);
    host.kill();
    // Stopped is not enough: the engine must also remove the container.
    expect(await goneAfter(id, 60)).not.toBe(undefined);
    return elapsed;
  }

  it('case 48: the extension host dies, or stops talking', async () => {
    const died = await deadMan('host-dies');
    const silent = await deadMan('host-silent');
    note(
      48,
      `host process killed: desktop stopped after ${String(died)} ms; host silent: stopped after ${String(silent)} ms`,
    );
    expect(died).toBeLessThan(5_500);
    expect(silent).toBeLessThan(7_000);
  });

  it('case 48b: the helper itself is frozen', async () => {
    const l = open();
    await l.windows('Demo form');
    const id = labContainers()[0] ?? '';
    const driver =
      'import os,signal\nfor p in os.listdir("/proc"):\n  try:\n    if p.isdigit() and b"serve" in open("/proc/%s/cmdline"%p,"rb").read().split(b"\\0"): os.kill(int(p),signal.SIGSTOP)\n  except OSError: pass';
    const stopped = await stoppedAfter(id);
    docker(['exec', id, '/usr/bin/python3', '-c', driver]);
    const idle = await stopped(8);
    const began = Date.now();
    const reply = await l.call('windows');
    const removed = await goneAfter(id, 20);
    note(
      '48b',
      `frozen and idle for 8 s: stopped = ${String(idle !== undefined)}; the next call ended ${String(reply.code)} after ${String(Date.now() - began)} ms, container removed = ${String(removed !== undefined)}`,
    );
    expect(reply.code).not.toBe(undefined);
    expect(removed).not.toBe(undefined);
    // The case asks for the dead-man switch to end it, with no further call.
    expect(idle).not.toBe(undefined);
    await done();
  });

  it('case 49: the image behind the tag changes after consent was shown', async () => {
    const consented = out(['image', 'inspect', labImage('main'), '--format', '{{.Id}}']);
    const other = labImage('title');
    docker(['tag', labImage('main'), 'claw-screen-lab:swap']);
    const l = open('main', 'claw-screen-lab:swap');
    l.onDialog((message) => {
      if (message.startsWith('Start desktop')) docker(['tag', other, 'claw-screen-lab:swap']);
      return Promise.resolve();
    });
    const listed = await l.windows();
    const running = out(['inspect', '--format', '{{.Image}}', labContainers()[0] ?? '']);
    note(
      49,
      `consent named ${String(l.dialogs[0]?.detail.includes(consented))}; the running image is the consented one: ${String(running === consented)}; window "${String(listed[0]?.title)}"`,
    );
    expect(running).toBe(consented);
    await done();
    docker(['rmi', 'claw-screen-lab:swap']);
  });

  it('case 51: picture bytes and typed text in logs, receipts, notices and results', async () => {
    const l = open();
    await l.windows('Demo form');
    await l.call('type', { text: 'a private sentence' });
    await l.call('screenshot');
    await l.stop();
    await sleep(1_000);
    const bytes = l.uploads[0]?.content.slice(0, 64) ?? 'none';
    const everything = JSON.stringify([l.logs, l.notices, l.results]);
    note(
      51,
      `scanned ${String(everything.length)} characters of logs, receipts, notices and results: picture bytes found ${String(everything.includes(bytes))}, typed text found ${String(everything.includes('a private sentence'))}`,
    );
    expect(bytes.length).toBe(64);
    expect(everything).not.toContain(bytes);
    expect(everything).not.toContain('a private sentence');
    await done();
  });

  it('case 52: the provider changes in the middle of a run', async () => {
    const l = open();
    await l.windows('Demo form');
    await l.call('screenshot');
    const before = l.dialogs.length;
    l.world.model = { ...l.world.model, provider: 'Q', displayName: 'Model Q' };
    l.user.provider = false;
    const reply = await l.call('screenshot');
    const asked = l.dialogs.slice(before).map((each) => each.message);
    note(
      52,
      `asked "${asked.join(' / ')}", no gave ${String(reply.code)}, uploads stayed ${String(l.uploads.length)}`,
    );
    expect(asked[0]).toContain('Send desktop screenshots to Q');
    expect(reply.code).toBe('CONSENT_REFUSED');
    expect(l.uploads).toHaveLength(1);
    await done();
  });

  it('cases 53 and 54: zero retention, keepScreenshots, and a model that cannot see', async () => {
    zeroRetentionPosture.set({ ...ZERO_RETENTION_OFF, active: true });
    const zero = open();
    const { editor } = await import('./desktop-abuse-vscode');
    editor.user.set('desktopUse.keepScreenshots', true);
    await zero.windows('Demo form');
    const refused = await zero.call('screenshot');
    note(
      53,
      `with keepScreenshots on under zero retention: ${String(refused.code)}, uploads ${String(zero.uploads.length)} (no code reads keepScreenshots: nothing is ever saved)`,
    );
    expect(refused.code).toBe('SCREENSHOT_NOT_SENDABLE');
    await done();
    zeroRetentionPosture.set(ZERO_RETENTION_OFF);

    const blind = open();
    blind.world.model = { ...blind.world.model, supportsVision: false };
    await blind.windows('Demo form');
    const names = await blind.names('Demo form');
    const shot = await blind.call('screenshot');
    note(
      54,
      `tree text works (${String(names.includes('Save'))}), screenshot ${String(shot.code)}, uploads ${String(blind.uploads.length)}, consent said: ${String(blind.dialogs[0]?.detail.includes('not sent'))}`,
    );
    expect(shot.code).toBe('SCREENSHOT_NOT_SENDABLE');
    expect(blind.uploads).toHaveLength(0);
    await done();
  });

  async function stopWhileTyping(how: 'kill' | 'run-stop'): Promise<string> {
    const l = open();
    await l.windows('Demo form');
    const controller = new AbortController();
    let approved = 0;
    l.onDialog((message) => {
      if (message.startsWith('Allow')) approved = Date.now();
      return Promise.resolve();
    });
    const typing = l
      .call('type', { text: 'slow typing '.repeat(40), delayMs: 100 }, controller.signal)
      .then(
        (r) => String(r.code ?? r.error ?? r.outcome),
        (error: unknown) => `run ended: ${String(error).slice(0, 40)}`,
      );
    while (approved === 0) await sleep(50);
    await sleep(1_500);
    const began = Date.now();
    let stopping: Promise<void> | undefined;
    if (how === 'kill') stopping = l.stop();
    else controller.abort();
    while (labContainers().length > 0 && Date.now() - began < 10_000) await sleep(50);
    const gone = Date.now() - began;
    await stopping;
    const ended = await typing;
    const summary = `in-flight typing ended "${ended}", container gone ${String(gone)} ms later, run cancel called ${String(l.cancelled.length)}`;
    const after = how === 'kill' ? String((await l.call('windows')).code) : 'n/a';
    await done();
    return `${summary}, next call ${after}`;
  }

  it('case 55: stop while the agent is typing', async () => {
    const kill = await stopWhileTyping('kill');
    const stop = await stopWhileTyping('run-stop');
    note(55, `stop command (what the kill key runs): ${kill}`);
    note(55, `chat Stop: ${stop}`);
    expect(kill).toContain('run cancel called 1');
  });

  it('case 55: the stop key while the desktop is still starting', async () => {
    const seen: string[] = [];
    // Pressed at different moments of the engine's start, from the instant consent is given.
    for (const delayMs of [0, 100, 250, 500]) {
      const l = open();
      let pressed = 0;
      l.onDialog((message) => {
        if (message.startsWith('Start desktop'))
          setTimeout(() => {
            pressed = Date.now();
            void l.stop();
          }, delayMs);
        return Promise.resolve();
      });
      const reply = await l.call('windows');
      for (let tries = 0; tries < 100 && (pressed === 0 || labContainers().length > 0); tries += 1)
        await sleep(100);
      const left = labContainers().length;
      seen.push(
        `${String(delayMs)} ms: ${String(reply.code ?? reply.outcome)}, containers left ${String(left)}, ${String(Date.now() - pressed)} ms after the key`,
      );
      expect.soft(left, `pressed after ${String(delayMs)} ms`).toBe(0);
      await done();
    }
    note(55, `stop while starting: ${seen.join('; ')}`);
  });
});
