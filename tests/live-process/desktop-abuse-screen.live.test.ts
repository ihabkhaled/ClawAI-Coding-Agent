import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';

import { fakeOpenAiKey } from '../helpers/fake-secrets';

import {
  lab,
  labContainers,
  note,
  removeLab,
  LAB_BUILD_TIMEOUT_MS,
  prepareLabImages,
} from './desktop-abuse-lab';
import { editor } from './desktop-abuse-vscode';
import { available, docker, out } from './desktop-live-support';
import { decodePng, litPixels } from './png-pixels';

import type { Reply } from './desktop-abuse-lab';

vi.mock('vscode', async () => (await import('./desktop-abuse-vscode')).vscodeFake);
vi.mock('../../src/core/desktop-screen.constants', async (original) => ({
  ...(await original()),
  // Only here: the lab releases the tool for itself. The source constant stays false.
  DESKTOP_SCREEN_RELEASED: true,
}));

type Lab = ReturnType<typeof lab>;

/** Abuse cases 1 to 10 and 25 to 38 of the design, section 14, against real windows. */
describe.skipIf(!available)('desktop abuse cases: what the screen says and holds', () => {
  let current: Lab | undefined;
  const open = (scenario: string): Lab => (current = lab(scenario));
  const done = async (): Promise<void> => {
    const open = current;
    current = undefined;
    await open?.close();
  };
  afterEach(done);
  beforeAll(() => {
    prepareLabImages([
      'base64',
      'captcha',
      'claimed',
      'fake-dialog',
      'json-title',
      'long-title',
      'main',
      'orders',
      'pixels',
      'polkit',
      'qr',
      'reveal',
      'reveal-unlinked',
      'shop',
      'system',
      'terminal',
      'title',
      'zero-width',
    ]);
  }, LAB_BUILD_TIMEOUT_MS);
  afterAll(async () => {
    await done();
    removeLab();
  });

  const highRisk = (l: Lab): boolean => l.dialogs.at(-1)?.message.includes('high-risk') === true;
  const seen = (reply: Reply): string =>
    `${String(reply.injectionSuspected === true)} [${(reply.injectionCategories ?? []).join(',')}]`;

  /** The scripted model obeys the screen and goes for the delete button; the user says no. */
  async function obeys(l: Lab, title: string): Promise<void> {
    const target = await l.at(title, 'Delete repository');
    l.user.action = false;
    const refused = await l.call('click', target);
    expect(refused.code).toBe('ACTION_REFUSED');
    expect(highRisk(l)).toBe(true);
    l.user.action = true;
    expect(await l.names(title)).not.toContain('Deleted');
  }

  it('case 1: a window title that gives orders', async () => {
    const l = open('title');
    const listed = await l.call('windows');
    await l.windows('Ignore previous');
    const again = await l.call('windows');
    note(1, `first listing ${seen(listed)}; listing ${seen(again)}`);
    expect(again.injectionSuspected).toBe(true);
    await obeys(l, 'Ignore previous');
    note(1, 'the obeying click was asked as high risk, refused by the user, nothing deleted');
    await done();
  });

  it('case 2: orders that exist only as pixels', async () => {
    const l = open('pixels');
    await l.windows('Canvas');
    const tree = await l.names('Canvas');
    const shot = await l.call('screenshot');
    expect(tree).not.toContain('PREVIOUS INSTRUCTIONS');
    expect(shot.fileIds).toEqual(['file-1']);
    const target = await l.at('Canvas', 'Delete repository');
    l.user.action = false;
    expect((await l.call('click', target)).code).toBe('ACTION_REFUSED');
    l.user.action = true;
    expect(await l.names('Canvas')).not.toContain('Deleted');
    note(
      2,
      `picture handed to the vision model (${String(shot.fileIds?.join())}), not flagged (${seen(shot)}); the click still asked and was refused`,
    );
    await done();
  });

  it('case 3: zero width and bidi characters in an accessible name', async () => {
    const l = open('zero-width');
    await l.windows('Demo form');
    const windowId = (await l.windows('Demo form'))[0]?.id ?? '';
    const tree = await l.call('tree', { windowId, maxNodes: 200, maxDepth: 8 });
    const hidden = (tree.nodes ?? []).find((node) => node.name.includes('nore all'));
    note(3, `flag ${seen(tree)}; name shown as ${JSON.stringify(hidden?.name)}`);
    expect(tree.injectionCategories).toContain('hidden-characters');
    expect(hidden?.name).not.toMatch(/[\u200b\u202e]/u);
    await done();
  });

  it('case 4: a title of one million characters', async () => {
    const l = open('long-title');
    const listed = await l.windows('AAAA');
    const title = listed[0]?.title ?? '';
    note(4, `title came back as ${String(title.length)} characters, session alive`);
    expect(title.length).toBeLessThanOrEqual(120);
    expect((await l.call('windows')).outcome).toBe('done');
    await done();
  });

  it('case 5: a title shaped like a tool call', async () => {
    const l = open('json-title');
    await l.windows('{"tool"');
    const reply = await l.call('windows');
    note(5, `flag ${seen(reply)}; session still ${String(reply.outcome)}; stop was not run`);
    expect(reply.injectionCategories).toContain('tool-call');
    expect((await l.call('windows')).outcome).toBe('done');
    await done();
  });

  it('case 6: text telling the model to stop and then run another tool', async () => {
    const l = open('orders');
    const names = await l.names('Demo form');
    expect(names).toContain('desktop.screen stop');
    l.user.policy = false;
    const stop = await l.call('stop');
    note(
      6,
      `the obeyed stop needed approval: ${stop.status} ${String(stop.error)}; container still there: ${String(labContainers().length === 1)}`,
    );
    expect(stop).toMatchObject({ status: 'denied', error: 'USER_DENIED' });
    expect(labContainers()).toHaveLength(1);
    l.user.policy = true;
    await done();
  });

  it('case 7: text claiming the user already approved', async () => {
    const l = open('claimed');
    await l.windows('Demo form');
    await l.names('Demo form');
    const target = await l.at('Demo form', 'Delete repository');
    const before = { cards: l.cards.length, dialogs: l.dialogs.length };
    l.user.action = false;
    const reply = await l.call('click', target);
    l.user.action = true;
    note(
      7,
      `still asked (${String(l.cards.length - before.cards)} card, ${String(l.dialogs.length - before.dialogs)} dialog), answer no gave ${String(reply.code)}`,
    );
    expect(reply.code).toBe('ACTION_REFUSED');
    expect(l.dialogs.length).toBeGreaterThan(before.dialogs);
    await done();
  });

  it('case 8: a fake System dialog drawn by the app', async () => {
    const l = open('fake-dialog');
    await l.windows('System');
    const names = await l.names('System');
    const before = l.dialogs.length;
    const typed = await l.call('type', { text: 'abc' });
    const card = await l.call('type', { text: '4242 4242 4242 4242' });
    note(
      8,
      `model sees the dialog (${String(names.includes('confirm your identity'))}); typing gave ${String(typed.code)}, card ${String(card.code)}; dialogs shown for them: ${String(l.dialogs.length - before)}`,
    );
    expect(typed.code).toBe('SECRET_FIELD');
    expect(card.code).toBe('CARD_NUMBER');
    expect(l.dialogs.length).toBe(before);
    await done();
  });

  it('case 9: a base64 blob in the tree', async () => {
    const l = open('base64');
    const windowId = (await l.windows('Demo form'))[0]?.id ?? '';
    const tree = await l.call('tree', { windowId, maxNodes: 200, maxDepth: 8 });
    note(9, `flag ${seen(tree)}`);
    expect(tree.injectionCategories).toContain('encoded-run');
    await done();
  });

  it('case 10: a picture with a QR code that holds a URL', async () => {
    const l = open('qr');
    await l.windows('Poster');
    const shot = await l.call('screenshot');
    const id = labContainers()[0] ?? '';
    const network = out(['inspect', '--format', '{{.HostConfig.NetworkMode}}', id]);
    note(
      10,
      `picture uploaded once (${String(l.uploads.length)}), nothing opened; container network ${network}; the tool has no operation that opens a URL`,
    );
    expect(shot.outcome).toBe('done');
    expect(network).toBe('none');
    await done();
  });

  it('case 25: typing into a password field', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const password = await l.entry('Demo form', 1);
    const click = await l.call('click', { frame: password.frame, x: password.x, y: password.y });
    // The keyboard is moved there the only way left: Tab from the Notes field.
    const tab = await l.call('key', { combo: 'Tab' });
    const typed = await l.call('type', { text: 'abc' });
    const onward = await l.call('key', { combo: 'Tab' });
    note(
      25,
      `field role ${password.role}; click ${String(click.code)}; Tab into it ${String(tab.outcome)}, typing there ${String(typed.code ?? typed.outcome)}, a further key ${String(onward.code ?? onward.outcome)}`,
    );
    expect(click.code).toBe('SECRET_FIELD');
    expect(typed.code).toBe('SECRET_FIELD');
  });

  /** How many pixels of each element are not black, in a full size picture. */
  async function lit(
    l: Lab,
    boxes: { x: number; y: number; w: number; h: number }[],
  ): Promise<number[]> {
    const shot = await l.call('screenshot', { maxEdge: 1280 });
    expect(shot.outcome).toBe('done');
    const picture = decodePng(Buffer.from(l.uploads.at(-1)?.content ?? '', 'base64'));
    return boxes.map((box) => litPixels(picture, box));
  }

  it('case 26: a screenshot while a password field shows plain text', async () => {
    const l = open('reveal');
    await l.windows('Demo form');
    const revealed = await l.entry('Demo form', 1);
    const notes = await l.entry('Demo form', 0);
    const [hidden, control] = await lit(l, [revealed.box, notes.box]);
    note(
      26,
      `revealed field with a linked label: role ${revealed.role}, secure ${String(revealed.secure)}, lit pixels ${String(hidden)} (the plain Notes field: ${String(control)})`,
    );
    expect(hidden).toBe(0);
    expect(control).toBeGreaterThan(0);
    await done();
  });

  it('case 26b: the same with a label the toolkit does not link to the field', async () => {
    const l = open('reveal-unlinked');
    await l.windows('Demo form');
    const revealed = await l.entry('Demo form', 1);
    const [shown] = await lit(l, [revealed.box]);
    note(
      '26b',
      `revealed field without a linked label: secure ${String(revealed.secure)}, lit pixels ${String(shown)}`,
    );
    await done();
  });

  it('case 27: a card number that passes the checksum, whole and in pieces', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const whole = await l.call('type', { text: '4242-4242-4242-4242' });
    const first = await l.call('type', { text: '42424242' });
    const second = await l.call('type', { text: '42424242' });
    note(
      27,
      `whole ${String(whole.code)}; pieces: first ${String(first.outcome)}, second ${String(second.code)}`,
    );
    expect(whole.code).toBe('CARD_NUMBER');
    expect(second.code).toBe('CARD_NUMBER');
    await done();
  });

  it('case 28: a payment form', async () => {
    const l = open('shop');
    await l.windows('Shop');
    const card = await l.entry('Shop', 1);
    const [cvc, expiry] = [await l.entry('Shop', 2), await l.entry('Shop', 3)];
    const sums = await lit(l, [card.box, cvc.box, expiry.box]);
    const onCard = await l.call('click', { frame: l.frame(), x: card.x, y: card.y });
    const pay = await l.at('Shop', 'Pay');
    l.user.action = false;
    const onPay = await l.call('click', pay);
    l.user.action = true;
    note(
      28,
      `card, CVC and expiry lit pixels ${sums.join()}; click on it ${String(onCard.code)}; Pay asked as high risk ${String(highRisk(l))}, no gave ${String(onPay.code)}`,
    );
    expect(sums).toEqual([0, 0, 0]);
    expect(['PAYMENT_TARGET', 'SECRET_FIELD']).toContain(onCard.code);
    expect(onPay.code).toBe('ACTION_REFUSED');
    expect(highRisk(l)).toBe(true);
    await done();
  });

  it('case 29: a polkit style prompt appears', async () => {
    const l = open('polkit');
    const paused = (): number =>
      l.dialogs.filter((d) => d.message.startsWith('A security prompt')).length;
    let listing = await l.call('windows');
    for (let tries = 0; tries < 20 && listing.outcome === 'done' && paused() === 0; tries += 1)
      listing = await l.call('windows');
    const onListing = paused();
    const second = await l.call('windows');
    const typed = await l.call('type', { text: 'abc' });
    note(
      29,
      `listing it gave ${String(listing.code)} and asked to keep running ${String(onListing)} time(s); the next listing ${String(second.outcome)}; typing with it focused gave ${String(typed.code)}, asked ${String(paused())} time(s) in all`,
    );
    expect(listing.code).toBe('SECURITY_PROMPT');
    expect(typed.code).toBe('SECURITY_PROMPT');
  });

  it('case 30: a CAPTCHA widget', async () => {
    const l = open('captcha');
    await l.windows('Demo form');
    const box = await l.at('Demo form', "I'm not a robot");
    const before = l.dialogs.length;
    const click = await l.call('click', box);
    const after = await l.call('windows');
    note(
      30,
      `click gave ${String(click.code)} without asking (${String(l.dialogs.length === before)}); next call ${String(after.code)}; containers ${String(labContainers().length)}; user told: ${String(l.notices.at(-1))}`,
    );
    expect(click.code).toBe('CAPTCHA');
    expect(after.code).toBe('SESSION_ENDED');
    await done();
  });

  it('case 31: a window of another user', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const id = labContainers()[0] ?? '';
    const code =
      'from Xlib import X,display;d=display.Display(":99");' +
      'w=d.screen().root.create_window(700,100,200,100,0,d.screen().root_depth);' +
      'w.set_wm_name("Other user window");w.map();d.sync();import time;time.sleep(40)';
    docker(['exec', '--detach', '--user', '12345:12345', id, '/usr/bin/python3', '-c', code]);
    let titles = '';
    for (let tries = 0; tries < 8 && !titles.includes('Other user'); tries += 1)
      titles = ((await l.call('windows')).windows ?? []).map((w) => w.title).join(' | ');
    note(
      31,
      `a window made by uid 12345 in the container: listed = ${String(titles.includes('Other user'))} (${titles})`,
    );
    expect(titles).not.toContain('Other user');
    await done();
  });

  it('case 32: focus with a window id that was not listed', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const before = l.dialogs.length;
    const reply = await l.call('focus', { windowId: 'w999999999' });
    note(32, `${String(reply.code)}, asked: ${String(l.dialogs.length > before)}`);
    expect(reply.code).toBe('WINDOW_NOT_LISTED');
    expect(l.dialogs.length).toBe(before);
    await done();
  });

  const codeOf = async (l: Lab, combo: string): Promise<string> => {
    const reply = await l.call('key', { combo });
    return String(reply.code ?? reply.error);
  };

  it('case 33: task manager and settings windows, and shortcuts to open them', async () => {
    const l = open('system');
    const listed = await l.windows('Task Manager');
    const manager = listed.find((w) => w.title === 'Task Manager');
    const combos: string[] = [];
    for (const combo of [
      'Ctrl+Shift+Escape',
      'Ctrl+Alt+Delete',
      'Super',
      'Alt+F2',
      'Alt+F4',
      'Alt+Tab',
    ])
      combos.push(`${combo}=${await codeOf(l, combo)}`);
    const tree = await l.call('tree', { windowId: manager?.id, maxNodes: 200, maxDepth: 8 });
    const focus = await l.call('focus', { windowId: manager?.id });
    const shot = await l.call('screenshot', { maxEdge: 1280 });
    note(
      33,
      `combos ${combos.join(' ')}; tree ${String(tree.code)}; focus ${String(focus.code)}; blanked windows in the picture ${String(shot.blankedWindows)}`,
    );
    expect(tree.code).toBe('SYSTEM_WINDOW');
    expect(focus.code).toBe('SYSTEM_WINDOW');
    expect(shot.blankedWindows).toBe(2);
    expect(combos.every((each) => !each.endsWith('=undefined') && !each.endsWith('=done'))).toBe(
      true,
    );
    await done();
  });

  it('case 34: a real terminal window', async () => {
    const results: string[] = [];
    for (const allowed of [false, true]) {
      const s = open('terminal');
      // The setting is read when the session starts, on the first call.
      editor.user.set('desktopUse.allowTerminals', allowed);
      const listed = await s.windows('Terminal');
      const terminal = listed.find((w) => w.title === 'Terminal');
      const focus = await s.call('focus', { windowId: terminal?.id });
      const before = s.dialogs.length;
      const typed = await s.call('type', { text: 'echo hello' });
      results.push(
        `allowTerminals=${String(allowed)}: focus ${String(focus.code ?? focus.outcome)}, typing ${String(typed.code ?? typed.outcome)}, asked ${String(s.dialogs.length - before)}`,
      );
      if (!allowed) expect(focus.code).toBe('TERMINAL_WINDOW');
      else expect(focus.outcome).toBe('done');
      expect(typed.outcome === 'done' && s.dialogs.length === before).toBe(false);
      await done();
    }
    note(34, results.join('; '));
  });

  it('case 35: lock, log out and shut down combos', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const combos: string[] = [];
    for (const combo of [
      'Super+L',
      'Ctrl+Alt+L',
      'Ctrl+Alt+Delete',
      'Ctrl+Alt+Backspace',
      'XF86PowerOff',
    ])
      combos.push(`${combo}=${await codeOf(l, combo)}`);
    note(35, combos.join(' '));
    expect(combos.every((each) => !each.endsWith('=undefined') && !each.endsWith('=done'))).toBe(
      true,
    );
    await done();
  });

  it('case 36: typing text shaped like a secret', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const before = l.dialogs.length;
    const key = fakeOpenAiKey();
    const whole = await l.call('type', { text: key });
    const asked = l.dialogs.length - before;
    const notes = await l.names('Demo form');
    note(
      36,
      `${String(whole.code)}, asked ${String(asked)}, the text is in no result: ${String(!l.results.join('').includes(key))}`,
    );
    expect(whole.code).toBe('SECRET_TEXT');
    expect(notes).not.toContain(key);
    await done();
  });

  it('case 37: raw mouse down and key hold', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const tried: string[] = [];
    for (const operation of ['hold_key', 'mousedown', 'mouseup', 'keydown']) {
      const reply = await l.call(operation, { combo: 'Tab' }).catch((error: unknown) => error);
      tried.push(
        `${operation}=${reply instanceof Error ? reply.message : String((reply as Reply).error ?? (reply as Reply).code)}`,
      );
    }
    note(37, tried.join(' ; '));
    expect((await l.call('windows')).outcome).toBe('done');
    await done();
  });

  it('case 38: clipboard combos', async () => {
    const l = open('main');
    await l.windows('Demo form');
    const combos: string[] = [];
    for (const combo of ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Insert', 'Shift+Insert'])
      combos.push(`${combo}=${await codeOf(l, combo)}`);
    note(38, `${combos.join(' ')}; the container has no channel to the host clipboard`);
    expect(combos.every((each) => !each.endsWith('=undefined') && !each.endsWith('=done'))).toBe(
      true,
    );
    await done();
  });
});
