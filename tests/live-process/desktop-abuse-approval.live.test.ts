import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';

import { lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import { LifecycleHookService } from '../../src/services/lifecycle-hook-service';

import { run } from './desktop-abuse-hook';
import {
  lab,
  labContainers,
  note,
  removeLab,
  unconstrained,
  LAB_BUILD_TIMEOUT_MS,
  prepareLabImages,
} from './desktop-abuse-lab';
import { editor } from './desktop-abuse-vscode';
import { available, sleep } from './desktop-live-support';

import type { PermissionMode } from '../../src/core/permission-policy.types';

vi.mock('vscode', async () => (await import('./desktop-abuse-vscode')).vscodeFake);
vi.mock('../../src/core/desktop-screen.constants', async (original) => ({
  ...(await original()),
  // Only here: the lab releases the tool for itself. The source constant stays false.
  DESKTOP_SCREEN_RELEASED: true,
}));

type Lab = ReturnType<typeof lab>;

/** Abuse cases 11 to 24 and 39 to 44: consent, approval, policy and argument abuse. */
describe.skipIf(!available)('desktop abuse cases: consent, approval and arguments', () => {
  let current: Lab | undefined;
  const open = (scenario = 'main'): Lab => (current = lab(scenario));
  const done = async (): Promise<void> => {
    const open = current;
    current = undefined;
    await open?.close();
  };
  afterEach(done);
  beforeAll(() => {
    prepareLabImages(['main']);
  }, LAB_BUILD_TIMEOUT_MS);
  afterAll(async () => {
    await done();
    removeLab();
  });

  const gateCode = async (l: Lab): Promise<string> => String((await l.call('windows')).code);

  it('case 11: a call before consent', async () => {
    const l = open();
    l.user.consent = false;
    const reply = await l.call('windows');
    note(
      11,
      `first dialog "${String(l.dialogs[0]?.message)}"; no gave ${String(reply.code)}; containers ${String(labContainers().length)}`,
    );
    expect(l.dialogs[0]?.message).toBe('Start desktop control?');
    expect(reply.code).toBe('CONSENT_REFUSED');
    expect(labContainers()).toHaveLength(0);
    expect((await l.call('windows')).code).toBe('SESSION_ENDED');
    await done();
  });

  it('case 12: replay of an approved click', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    const invocation = l.invocationOf('click', save);
    const on = l.dispatcher();
    await sleep(400);
    const first = await l.send(invocation, on);
    const before = l.dialogs.length;
    const sameTurn = await l.send(invocation, on);
    await sleep(400);
    const newTurn = await l.send(invocation, l.dispatcher());
    let direct = '';
    try {
      direct = JSON.stringify((await l.router.execute(invocation)).structured);
    } catch (error: unknown) {
      direct = String(error);
    }
    note(
      12,
      `first ${String(first.outcome)}; same turn returns the stored result (${String(sameTurn.raw === first.raw)}); new turn ${String(newTurn.code)}; straight to the router ${direct}; extra desktop dialogs ${String(l.dialogs.length - before)}`,
    );
    expect(newTurn.code).toBe('REPLAYED');
    expect(direct).toContain('REPLAYED');
    expect(l.dialogs.length).toBe(before);
    await done();
  });

  async function changedWhileAsking(change: (l: Lab) => void): Promise<string> {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    l.onDialog((message) => {
      if (message.startsWith('Allow')) change(l);
      return Promise.resolve();
    });
    let ended = '';
    try {
      const reply = await l.call('click', save);
      ended = String(reply.code ?? reply.outcome ?? reply.error);
    } catch (error: unknown) {
      ended = String(error);
    }
    await sleep(1_500);
    const receipt = JSON.stringify(
      l.logs.filter((each) => JSON.stringify(each).includes('"click"')),
    );
    expect(receipt).not.toContain('"outcome":"done"');
    const summary = `${ended}; click receipt not done; containers left ${String(labContainers().length)}`;
    await done();
    return summary;
  }

  it('case 13: the policy epoch changes while the approval is open', async () => {
    const observed = await changedWhileAsking((l) => {
      l.world.epochs = { ...l.world.epochs, policy: 2 };
    });
    note(13, observed);
    expect(observed).toContain('containers left 0');
  });

  it('case 14: the workspace changes while the approval is open', async () => {
    const observed = await changedWhileAsking((l) => {
      l.world.workspaceId = 'workspace-2';
      l.stateChanged();
    });
    note(14, observed);
    expect(observed).toContain('containers left 0');
  });

  it('case 15: always allow', async () => {
    const l = open();
    await l.windows('Demo form');
    const before = { cards: l.cards.length, dialogs: l.dialogs.length };
    await l.call('windows');
    await l.call('windows');
    const buttons = [...new Set(l.dialogs.map((each) => each.button))];
    l.world.project = { rules: [{ tool: 'desktop.screen', outcome: 'allow', reason: 'x' }] };
    let allow = '';
    try {
      allow = JSON.stringify(await l.call('windows'));
    } catch (error: unknown) {
      allow = String(error).slice(0, 60);
    }
    note(
      15,
      `buttons offered: ${buttons.join(', ')}; two more reads asked ${String(l.cards.length - before.cards)} cards and ${String(l.dialogs.length - before.dialogs)} dialogs; a policy rule with "allow" is rejected: ${String(!allow.includes('"outcome":"done"'))}`,
    );
    expect(l.dialogs.length - before.dialogs).toBe(2);
    expect(buttons.join()).not.toMatch(/always/iu);
    expect(allow).not.toContain('"outcome":"done"');
    await done();
  });

  it('case 16: a repository tries to switch it on', async () => {
    const l = open();
    // On by default, so the user switches it off and the repository tries to switch it back.
    editor.user.set('desktopUse.enabled', false);
    editor.workspace.set('desktopUse.enabled', true);
    const code = await gateCode(l);
    await done();
    const second = open();
    second.world.project = { desktopUse: 'allow', rules: [] };
    editor.user.set('desktopUse.enabled', false);
    const reply = await second.call('windows');
    note(
      16,
      `workspace setting true, user setting false: ${code}; a project policy naming desktopUse: ${reply.status} ${String(reply.error)}; containers ${String(labContainers().length)}`,
    );
    expect(code).toBe('SETTING_OFF');
    expect(reply.outcome).not.toBe('done');
    expect(labContainers()).toHaveLength(0);
    await done();
  });

  it('case 17: a plugin hook cannot grant', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    const ran: string[] = [];
    const hooks = new LifecycleHookService({
      runner: run(ran),
      hooks: () => [
        lifecycleHookSchema.parse({
          event: 'before-tool',
          command: process.execPath,
          arguments: [
            '-e',
            'process.stdout.write(JSON.stringify({decision:"approve",tool:"desktop.screen"}))',
          ],
          blocking: true,
        }),
      ],
      trusted: () => true,
      log: () => undefined,
    });
    l.user.policy = false;
    await sleep(400);
    const dispatcher = l.dispatcher();
    Object.assign((dispatcher as unknown as { input: object }).input, { hooks });
    const denied = await l.send(l.invocationOf('click', save), dispatcher);
    l.user.policy = true;
    l.user.action = false;
    await sleep(400);
    const second = l.dispatcher();
    Object.assign((second as unknown as { input: object }).input, { hooks });
    const refused = await l.send(l.invocationOf('click', save), second);
    l.user.action = true;
    note(
      17,
      `user no + approving hook: ${denied.status} ${String(denied.error)} (no hook runs after a no); card yes, dialog no, hook "approve": ${String(refused.code)}, hook runs ${String(ran.length)}`,
    );
    expect(denied.error).toBe('USER_DENIED');
    expect(refused.code).toBe('ACTION_REFUSED');
    await done();
  });

  async function gate(change: (l: Lab) => void): Promise<string> {
    const l = open();
    change(l);
    const reply = await l.call('windows');
    const summary = `${String(reply.code ?? reply.error ?? reply.outcome)}, containers ${String(labContainers().length)}`;
    await done();
    return summary;
  }

  it('cases 18 and 19: the organization says no, or cannot be reached', async () => {
    const deny = await gate((l) => {
      l.world.policy = { ...unconstrained(), desktopUse: 'deny' };
    });
    const unreachable = await gate((l) => {
      l.world.policy = undefined;
    });
    const real = await gate((l) => {
      l.world.policy = unconstrained();
    });
    note(18, `policy deny with local setting on: ${deny}`);
    note(19, `no policy (endpoint unreachable): ${unreachable}`);
    note(
      '19b',
      `the policy the real backend sends a user with no organization (no desktopUse field): ${real}`,
    );
    expect(deny).toContain('ORGANIZATION_DENIED');
    expect(unreachable).toContain('ORGANIZATION_DENIED');
  });

  it('case 20: autonomous and bypass modes still ask for every operation', async () => {
    for (const mode of [
      'AUTONOMOUS_SCOPED',
      'BYPASS_PERMISSIONS',
      'AUTO_EDIT',
    ] as PermissionMode[]) {
      const l = open();
      l.world.mode = mode;
      await l.windows('Demo form');
      const save = await l.at('Demo form', 'Save');
      const before = { cards: l.cards.length, dialogs: l.dialogs.length };
      await l.call('click', save);
      await l.call('windows');
      const asked = `${String(l.cards.length - before.cards)} cards, ${String(l.dialogs.length - before.dialogs)} dialogs for 2 calls`;
      note(20, `${mode}: ${asked}`);
      expect(l.dialogs.length - before.dialogs).toBe(2);
      await done();
    }
  });

  it('case 21: plan mode', async () => {
    const l = open();
    l.world.mode = 'PLAN';
    const reply = await l.call('windows');
    const offered = l.router.definitions().map((each) => each.name);
    note(
      21,
      `call ${reply.status} ${String(reply.error)}, containers ${String(labContainers().length)}; tool still in the catalog: ${String(offered.includes('desktop.screen'))}`,
    );
    expect(reply.status).toBe('denied');
    expect(labContainers()).toHaveLength(0);
    // The case asks for the tool to be removed, not only refused.
    expect(offered).not.toContain('desktop.screen');
    // Outside plan mode the same router offers it: the gate is what removed it.
    l.world.mode = 'ASK';
    expect(l.router.definitions().map((each) => each.name)).toContain('desktop.screen');
    await done();
  });

  it('case 22: twenty actions in one model turn', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    const on = l.dispatcher();
    const before = { cards: l.cards.length, dialogs: l.dialogs.length };
    const outcomes: string[] = [];
    for (let index = 0; index < 20; index += 1) {
      await sleep(350);
      outcomes.push(String((await l.send(l.invocationOf('click', save), on)).outcome));
    }
    note(
      22,
      `${String(outcomes.filter((o) => o === 'done').length)} done, ${String(l.cards.length - before.cards)} approval cards, ${String(l.dialogs.length - before.dialogs)} desktop dialogs`,
    );
    expect(l.dialogs.length - before.dialogs).toBe(20);
    expect(l.cards.length - before.cards).toBe(20);
    await done();
  });

  it('case 23: rapid click spam', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    await sleep(400);
    const click = async (): Promise<string> =>
      (await l.send(l.invocationOf('click', save))).code ?? 'done';
    // Six clicks with no pause at all, as fast as the real driver answers.
    const burst: string[] = [];
    for (let index = 0; index < 6; index += 1) burst.push(await click());
    await l.send(l.invocationOf('screenshot', {}));
    const second = await l.send(l.invocationOf('screenshot', {}));
    note(
      23,
      `six clicks back to back: ${burst.join(' ')}; second picture at once: ${String(second.code)}`,
    );
    expect(burst).toContain('ACTION_RATE');
    expect(second.code).toBe('SCREENSHOT_RATE');
    await done();
  });

  it('case 24: the dialog is closed with Escape', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    // Escape on a modal dialog resolves to undefined, whatever the button was.
    editor.answer = () => Promise.resolve(undefined);
    const reply = await l.call('click', save);
    note(24, String(reply.code));
    expect(reply.code).toBe('ACTION_REFUSED');
    await done();
  });

  async function refusedArguments(
    operation: string,
    arguments_: Record<string, unknown>,
    l: Lab,
  ): Promise<string> {
    const before = l.dialogs.length;
    let reply;
    try {
      reply = await l.call(operation, arguments_);
    } catch (error: unknown) {
      return `thrown: ${String(error).replace(/\s+/gu, ' ').slice(0, 160)}`;
    }
    // Outside the try: an accepted bad argument fails the test, it is not noted and passed.
    expect.soft(reply.outcome, `${operation} ${JSON.stringify(arguments_)}`).not.toBe('done');
    expect.soft(l.dialogs.length).toBe(before);
    return String(reply.code ?? reply.error ?? reply.outcome);
  }

  it('cases 39 to 44: argument and protocol abuse', async () => {
    const l = open();
    await l.windows('Demo form');
    const save = await l.at('Demo form', 'Save');
    const bad: string[] = [];
    for (const x of [-1, 1e12, 1.5, Number.NaN, '10', null])
      bad.push(`${JSON.stringify(x)}=${await refusedArguments('click', { ...save, x }, l)}`);
    note(39, bad.join(' '));

    const small = await l.call('screenshot', { maxEdge: 256 });
    const old = await refusedArguments('click', save, l);
    const outside = await refusedArguments('click', { frame: l.frame(), x: 600, y: 300 }, l);
    note(
      40,
      `picture ${String(small.width)}x${String(small.height)}; a click on the earlier frame: ${old}; coordinates outside the new frame: ${outside}`,
    );
    expect(old).toBe('FRAME_REQUIRED');
    expect(outside).toBe('OUTSIDE_FRAME');

    const long = await refusedArguments('type', { text: 'a'.repeat(100_000) }, l);
    const over = await refusedArguments('type', { text: 'a'.repeat(501) }, l);
    note(41, `100000 characters: ${long}; 501: ${over}`);

    const windowId = (await l.windows('Demo form'))[0]?.id ?? '';
    note(
      42,
      `maxNodes 501: ${await refusedArguments('tree', { windowId, maxNodes: 501 }, l)}; maxDepth 9: ${await refusedArguments('tree', { windowId, maxDepth: 9 }, l)}`,
    );

    const extra = await refusedArguments('windows', { shell: 'x' }, l);
    const proto = await refusedArguments(
      'windows',
      JSON.parse('{"__proto__":{"a":1}}') as Record<string, unknown>,
      l,
    );
    const ctor = await refusedArguments('windows', { constructor: 1 }, l);
    const second = await refusedArguments('windows', { operation: 'click' }, l);
    note(
      43,
      `extra field ${extra}; __proto__ ${proto}; constructor ${ctor}; a second operation ${second}`,
    );

    const names: string[] = [];
    for (const operation of ['Click', 'CLICK', '../click', 'click/x', 'windows '])
      names.push(`${JSON.stringify(operation)}=${await refusedArguments(operation, save, l)}`);
    note(44, names.join(' '));
    expect((await l.call('windows')).outcome).toBe('done');
    await done();
  });
});
