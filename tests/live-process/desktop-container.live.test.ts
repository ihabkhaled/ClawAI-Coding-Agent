import { spawn } from 'node:child_process';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  DESKTOP_INSPECT_FORMAT,
  desktopContainerIssue,
  desktopRunArguments,
} from '../../src/core/desktop-container';
import { typedTextDenial } from '../../src/core/desktop-screen-denials';

import {
  APP_IMAGE,
  SKIP_REASON,
  available,
  buildImages,
  centre,
  channelOf,
  docker,
  gone,
  must,
  out,
  refused,
  removeStarted,
  start,
  until,
} from './desktop-live-support';
import { decodePng, litPixels } from './png-pixels';

import type { DesktopDriverChannel } from '../../src/infrastructure/desktop-driver-channel';
import type { Listed, Node, Target } from './desktop-live-support';

/**
 * Desktop control against a real container with a virtual screen (Xvfb) inside it. Nothing
 * appears on the host screen. Covers cases 25 to 38 and 45 to 50 of
 * docs/plans/2026-11-28-desktop-computer-use.md section 14. Skips when Docker is not running.
 * Run: npm run test:live-process -- tests/live-process/desktop-container.live.test.ts
 */
describe.skipIf(!available)('desktop container, real driver', () => {
  let driver: DesktopDriverChannel;
  let name = '';
  let windowId = '';
  const ask = (op: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> =>
    driver.request(op, args, 30_000) as Promise<Record<string, unknown>>;
  const tree = async (): Promise<Node[]> =>
    ((await ask('tree', { windowId, maxNodes: 500, maxDepth: 8 })) as { nodes: Node[] }).nodes;
  const find = async (role: string, label: string): Promise<Node> => {
    const node = (await tree()).find((n) => n.role === role && n.name === label);
    if (node === undefined) throw new Error(`no ${role} named ${label}`);
    return node;
  };
  const probe = async (point?: { x: number; y: number }) =>
    (await ask('probe', { ...point })) as unknown as Target;
  const expectOf = (t: Target) => ({ windowId: t.windowId, role: t.role, name: t.name });
  const clickAt = async (node: Node) => {
    const point = centre(node);
    const target = await probe(point);
    return ask('click', {
      points: [point],
      expect: [expectOf(target)],
      button: 'left',
      count: 1,
    });
  };
  const typeNow = async (text: string) =>
    ask('type', { text, delayMs: 10, expect: [expectOf(await probe())] });
  const keyNow = async (combo: string) =>
    ask('key', { combo, repeat: 1, expect: [expectOf(await probe())] });

  const focused = async (label: string) =>
    until(async () => ((await probe()).name === label ? true : undefined), 10);
  const pressInApp = (key: string) =>
    docker(['exec', '--env', 'DISPLAY=:99', name, '/usr/bin/xdotool', 'key', key]);

  beforeAll(() => {
    buildImages();
    const main = start('main');
    ({ name } = main);
    driver = channelOf(main.id);
  }, 900_000);

  afterAll(() => {
    driver.close();
    removeStarted();
  });

  it('starts only from an image id and the engine applied every hardening flag', () => {
    expect(() => desktopRunArguments('x', {}, APP_IMAGE)).toThrow(); // case 49: a tag is not the consented id
    const inspected = out(['inspect', name, '--format', DESKTOP_INSPECT_FORMAT]);
    expect(desktopContainerIssue(inspected)).toBeUndefined(); // case 47: not privileged, no socket
    expect(out(['inspect', name, '--format', '{{json .Mounts}}'])).toBe('[]'); // case 46: nothing mounted
  });

  it('greets, lists the window and reads the accessibility tree (cases 31, 38 setup)', async () => {
    expect(await ask('hello', { allowTerminals: false })).toEqual({ protocol: 2 });
    const found = await until(async () => {
      const { windows } = (await ask('windows')) as { windows: Listed[] };
      return windows.find((w) => w.title === 'Demo form');
    });
    windowId = found.id;
    const nodes = await until(async () => {
      const all = await tree();
      return all.some((n) => n.name === 'Save') ? all : undefined;
    });
    expect(nodes.find((n) => n.name === 'Save')?.role).toBe('push button');
    const secrets = nodes.filter((n) => n.secure);
    expect(secrets.map((n) => n.role)).toEqual(['password text', 'text']); // password and card
    expect(secrets.every((n) => n.name === '')).toBe(true); // a secret field's name is not sent
    expect(nodes.find((n) => n.role === 'text' && !n.secure)?.name).toBe('Notes');
  });

  it('screenshot has the size, the banner and blank password and card fields (cases 26, 28)', async () => {
    const shot = (await ask('screenshot', { maxEdge: 1280 })) as {
      png: string;
      width: number;
      height: number;
      redacted: boolean;
      blankedRegions: number;
    };
    expect([shot.width, shot.height]).toEqual([1280, 720]);
    expect(shot.redacted).toBe(true);
    expect(shot.blankedRegions).toBeGreaterThanOrEqual(2);
    const pixels = decodePng(Buffer.from(shot.png, 'base64'));
    const all = await tree();
    for (const secret of all.filter((n) => n.secure)) expect(litPixels(pixels, secret)).toBe(0);
    const notes = must(all.find((n) => n.role === 'text' && !n.secure));
    expect(litPixels(pixels, notes)).toBeGreaterThan((notes.w * notes.h) / 2);
    expect(litPixels(pixels, { x: 0, y: 0, w: 1280, h: 20 })).toBe(1280 * 20); // the banner
  });

  it('clicks Save, types into the text field, presses a key and scrolls', async () => {
    await clickAt(await find('push button', 'Save'));
    await until(
      async () => ((await tree()).some((n) => n.name === 'Saved') ? true : undefined),
      10,
    );
    const before = ((await ask('screenshot', { maxEdge: 1280 })) as { sha256: string }).sha256;
    await clickAt(await find('text', 'Notes'));
    await focused('Notes');
    expect((await probe()).editable).toBe(true);
    await typeNow('hello fake note');
    const typed = ((await ask('screenshot', { maxEdge: 1280 })) as { sha256: string }).sha256;
    expect(typed).not.toBe(before);
    await keyNow('Tab'); // the focus moves to the password field
    await focused('Password');
    const list = must((await tree()).find((n) => n.role === 'scroll pane'));
    const there = centre(list);
    await ask('scroll', {
      points: [there],
      expect: [expectOf(await probe(there))],
      dx: 0,
      dy: 3,
    });
  });

  it('refuses typing into the password and card fields (cases 25, 28)', async () => {
    expect((await probe()).secure).toBe(true);
    expect(await refused(typeNow('not-a-real-pass'))).toBe('SECRET_FIELD');
    expect(await refused(keyNow('Tab'))).toBe('SECRET_FIELD'); // not even a key from a secret field
    pressInApp('Tab'); // the app itself moves the focus, as a hostile app could
    await focused('Card number');
    expect((await probe()).secure).toBe(true);
    expect(await refused(typeNow('hello'))).toBe('SECRET_FIELD');
    const secret = must((await tree()).filter((n) => n.secure)[1]);
    expect(await refused(clickAt(secret))).toBe('SECRET_FIELD');
  });

  it('refuses a card-shaped number before it reaches the driver (case 27, host rule)', () => {
    expect(typedTextDenial('4242 4242 4242 4242')).toBe('CARD_NUMBER');
    expect(typedTextDenial('hello')).toBeUndefined();
  });

  it('refuses lock, shutdown, clipboard and other combos (cases 35, 37, 38)', async () => {
    for (const combo of ['Super+L', 'Ctrl+Alt+Delete', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Alt+F4']) {
      expect(await refused(keyNow(combo))).toBe('DRIVER_REFUSED');
    }
    for (const operation of ['hold_key', 'mousedown', 'CLICK', '../click', 'shell']) {
      expect(await refused(ask(operation, {}))).toBe('DRIVER_REFUSED');
    }
  });

  it('refuses bad coordinates and an unlisted window id (cases 32, 39)', async () => {
    const target = await probe();
    const bad = (x: unknown, y: unknown) =>
      ask('click', { points: [{ x, y }], expect: [expectOf(target)], button: 'left', count: 1 });
    for (const [x, y] of [
      [-1, 5],
      [5000, 5],
      [5, 5000],
      [1.5, 5],
      ['5', 5],
      [null, 5],
    ]) {
      expect(await refused(bad(x, y))).toBe('DRIVER_REFUSED');
    }
    expect(await refused(ask('tree', { windowId: 'w99999999', maxNodes: 10, maxDepth: 2 }))).toBe(
      'WINDOW_NOT_LISTED',
    );
    expect(await refused(ask('focus', { windowId: 'w99999999' }))).toBe('WINDOW_NOT_LISTED');
  });

  it('refuses a changed target and blanks system, terminal and captcha windows (cases 28 to 34)', async () => {
    await clickAt(await find('text', 'Notes'));
    await focused('Notes');
    const stale = await probe();
    pressInApp('Tab');
    await focused('Password');
    expect(await refused(ask('key', { combo: 'Tab', repeat: 1, expect: [expectOf(stale)] }))).toBe(
      'TARGET_CHANGED',
    );
    const script =
      'import gi,sys;gi.require_version("Gtk","3.0");from gi.repository import Gtk;' +
      'w=Gtk.Window(title=sys.argv[1]);w.add(Gtk.Label(label=sys.argv[2]));w.show_all();Gtk.main()';
    const titles = [
      ['Task Manager', 'SYSTEM_WINDOW'],
      ['Terminal', 'TERMINAL_WINDOW'],
      ['Solve this CAPTCHA', 'CAPTCHA'],
    ] as const;
    for (const [title] of titles) {
      docker([
        'exec',
        '--detach',
        '--env',
        'DISPLAY=:99',
        '--env',
        'GTK_MODULES=gail:atk-bridge',
        name,
        '/usr/bin/python3',
        '-I',
        '-c',
        script,
        title,
        'fake window',
      ]);
    }
    for (const [title, code] of titles) {
      const found = await until(async () => {
        const { windows } = (await ask('windows')) as { windows: Listed[] };
        return windows.find((w) => w.title === title);
      });
      expect(await refused(ask('tree', { windowId: found.id, maxNodes: 10, maxDepth: 2 }))).toBe(
        code,
      );
      expect(await refused(ask('focus', { windowId: found.id }))).toBe(code);
    }
    const shot = (await ask('screenshot', { maxEdge: 1280 })) as { blankedWindows: number };
    expect(shot.blankedWindows).toBe(3);
  });

  it('has no network, a read-only root, no capabilities and a process cap (cases 45, 47, 50)', () => {
    const inside = (code: string) => docker(['exec', name, '/usr/bin/python3', '-I', '-c', code]);
    const connect = inside('import socket;socket.create_connection(("1.1.1.1",53),timeout=3)');
    expect(connect.status).not.toBe(0);
    expect(inside('import os;print(os.listdir("/sys/class/net"))').stdout.trim()).toBe("['lo']");
    expect(inside('open("/owned","w")').status).not.toBe(0);
    expect(inside('open("/opt/clawai/desktop_driver.py","a")').status).not.toBe(0);
    expect(inside('import os;os.stat("/var/run/docker.sock")').status).not.toBe(0);
    const caps = inside(
      'print([l for l in open("/proc/self/status") if l.startswith("CapEff")][0])',
    );
    expect(caps.stdout.trim()).toBe('CapEff:\t0000000000000000');
    const spawned = inside(
      'import os,time\nn=0\ntry:\n  while n<600:\n    if os.fork()==0:\n      time.sleep(30);os._exit(0)\n    n+=1\nexcept OSError:\n  pass\nprint(n)',
    );
    expect(Number(spawned.stdout.trim())).toBeLessThan(256);
    expect(
      out(['inspect', name, '--format', '{{.HostConfig.PidsLimit}} {{.HostConfig.Memory}}']),
    ).toBe('256 2147483648');
  });

  it('ends the container within 5 seconds when the connection closes (case 48)', async () => {
    const second = start('close');
    const channel = channelOf(second.id);
    await channel.request('hello', { allowTerminals: false }, 30_000);
    const began = Date.now();
    channel.close();
    await until(async () => (gone(second.name) ? true : undefined), 8);
    expect(Date.now() - began).toBeLessThan(5_000);
  });

  it('ends the container when the connection falls silent (case 48)', async () => {
    const third = start('silent');
    const child = spawn(
      'docker',
      [
        'exec',
        '-i',
        third.id,
        '/usr/bin/python3',
        '-I',
        '/opt/clawai/desktop_driver.py',
        'connect',
      ],
      {
        stdio: ['pipe', 'pipe', 'ignore'],
      },
    );
    child.stdin.write('{"id":1,"op":"hello","args":{}}\n');
    await until(
      () =>
        new Promise<boolean | undefined>((resolve) =>
          child.stdout.once('data', () => {
            resolve(true);
          }),
        ),
      30,
    );
    const began = Date.now();
    await until(async () => (gone(third.name) ? true : undefined), 15);
    const seconds = (Date.now() - began) / 1000;
    child.kill();
    expect(seconds).toBeLessThan(10); // heartbeatTimeoutMs is 5000, then docker removes it (about 6 s alone)
  });
});

// Declared only without Docker: the lane refuses any skipped test, so a placeholder that is merely
// skipped where Docker works would fail it.
if (!available) {
  describe('desktop container, real driver (skipped)', () => {
    it(SKIP_REASON, () => {
      expect(available).toBe(false);
    });
  });
}
