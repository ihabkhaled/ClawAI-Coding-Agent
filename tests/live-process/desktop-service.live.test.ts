import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { desktopContainers } from '../../src/services/desktop-containers';
import { DesktopScreenService } from '../../src/services/desktop-screen-service';

import {
  APP_IMAGE,
  ROOT,
  available,
  buildImages,
  centre,
  docker,
  must,
  out,
  sleep,
  until,
} from './desktop-live-support';

import type { DesktopReceipt } from '../../src/core/desktop-screen.types';
import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import type { DesktopActionRequest } from '../../src/services/desktop-screen.types';
import type { Listed, Node } from './desktop-live-support';

/**
 * The whole service on the real engine path: consent, provider consent, the approval of every
 * action, the hard denials before the question, and the stop. Only the user's answers are made up.
 */
interface Reply {
  readonly outcome?: string;
  readonly code?: string;
  readonly frame?: string;
  readonly windows?: Listed[];
  readonly nodes?: Node[];
  readonly fileIds?: readonly string[];
}

describe.skipIf(!available)('desktop service on a real container', () => {
  beforeAll(() => {
    buildImages();
  }, 900_000);

  const runs: string[] = [];
  const ends: string[] = [];
  const answers = { consent: true, provider: true, action: true };
  const asked: DesktopActionRequest[] = [];
  let clock = 0;
  let calls = 0;
  const receipts: DesktopReceipt[] = [];
  let frame = '';

  const containerCount = (runId: string): number =>
    out(['ps', '-a', '-q', '--filter', `label=com.clawai.owner=${runId}`])
      .split('\n')
      .filter(Boolean).length;

  function build(label: string, pending?: { hold: boolean }) {
    const runId = `clawai-t16-${label}-${String(process.pid)}`;
    runs.push(runId);
    const containers = desktopContainers({
      files: {} as unknown as VscodeFileTransactionAdapter,
      accountId: () => runId,
      workspaceId: () => 'workspace-1',
      cwd: ROOT,
    });
    const service = new DesktopScreenService({
      block: () => undefined,
      binding: (id) => ({
        runId: id,
        accountId: runId,
        backendUrl: 'https://example.test',
        workspaceId: 'workspace-1',
        image: APP_IMAGE,
        allowTerminals: false,
        epochs: '1',
      }),
      containers,
      approvals: {
        consent: async () => answers.consent,
        provider: async () => answers.provider,
        action: async (request, signal) => {
          asked.push(request);
          const hold = pending?.hold === true && request.operation.operation === 'wait';
          if (hold)
            await new Promise<void>((resolve) => {
              signal.addEventListener('abort', () => {
                resolve();
              });
            });
          return answers.action && !hold;
        },
        resume: async () => false,
      },
      vision: () => ({ provider: 'P', model: 'M' }),
      upload: async () => 'file-1',
      record: (receipt) => receipts.push(receipt),
      now: () => clock,
      onState: () => undefined,
      onEnded: ({ reason }) => ends.push(reason),
      warn: (message) => {
        process.stdout.write(`warn: ${message}\n`);
      },
    });
    const call = async (
      operation: string,
      arguments_: Record<string, unknown> = {},
      invocationId = `t16-${String((calls += 1))}`,
    ) => {
      clock += 5_000;
      const output = await service.execute({
        operation,
        arguments: arguments_ as never,
        runId,
        invocationId,
      });
      const structured = output.structured as Reply;
      if (typeof structured.frame === 'string') frame = structured.frame;
      return { ...structured, fileIds: output.fileIds } as Reply;
    };
    return { call, runId, service };
  }

  afterAll(() => {
    for (const runId of runs) {
      for (const each of out([
        'ps',
        '-a',
        '-q',
        '--filter',
        `label=com.clawai.owner=${runId}`,
      ]).split('\n'))
        if (each !== '') docker(['rm', '-f', each]);
    }
  });

  it('starts nothing when the user says no to the consent (cases 11, 49)', async () => {
    answers.consent = false;
    const { call, runId } = build('no');
    expect(await call('windows')).toMatchObject({ outcome: 'refused', code: 'CONSENT_REFUSED' });
    expect(containerCount(runId)).toBe(0);
    answers.consent = true;
  });

  it('asks before every action, does nothing on no, and acts on yes (cases 20, 22)', async () => {
    answers.consent = true;
    const { call, runId } = build('yes');
    let listing = await call('windows');
    for (let tries = 0; tries < 30 && (listing.windows ?? []).length === 0; tries += 1) {
      await sleep(500);
      listing = await call('windows');
    }
    const demo = (listing.windows ?? []).find((w) => w.title === 'Demo form');
    expect(demo).toBeDefined();
    expect(containerCount(runId)).toBe(1);
    const windowId = must(demo).id;
    const nodes = async () => {
      const shown = await call('tree', { windowId, maxNodes: 200, maxDepth: 8 });
      return shown.nodes ?? [];
    };
    const at = (node: Node) => ({ frame, ...centre(node) });
    // the provider was named in the consent, so the picture may go to it
    expect(await call('screenshot', { maxEdge: 1024 })).toMatchObject({
      outcome: 'done',
      fileIds: ['file-1'],
    });
    const save = must((await nodes()).find((n) => n.name === 'Save'));
    asked.length = 0;
    answers.action = false;
    expect(await call('click', at(save))).toMatchObject({ code: 'ACTION_REFUSED' });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.targets[0]).toMatchObject({ role: 'push button', name: 'Save' });
    expect((await nodes()).some((n) => n.name === 'Saved')).toBe(false); // nothing happened
    answers.action = true;
    expect(await call('click', at(save))).toMatchObject({ outcome: 'done' });
    await until(
      async () => ((await nodes()).some((n) => n.name === 'Saved') ? true : undefined),
      10,
    );
    // typing and keys need an answer too; the first typing is flagged as high risk
    const notes = must((await nodes()).find((n) => n.role === 'text' && !n.secure));
    expect(await call('click', at(notes))).toMatchObject({ outcome: 'done' });
    asked.length = 0;
    expect(await call('type', { text: 'fake note' })).toMatchObject({ outcome: 'done' });
    expect(asked[0]?.risks.length).toBeGreaterThan(0);
    expect(await call('key', { combo: 'Tab' })).toMatchObject({ outcome: 'done' });
    // hard denials come before the question: the user is never asked about these
    asked.length = 0;
    expect(await call('type', { text: 'abc' })).toMatchObject({ code: 'SECRET_FIELD' });
    expect(await call('type', { text: '4242 4242 4242 4242' })).toMatchObject({
      code: 'CARD_NUMBER',
    });
    expect(await call('key', { combo: 'Super+L' })).toMatchObject({ code: 'INVALID_ARGUMENTS' });
    expect(await call('hold_key', { combo: 'a' })).toMatchObject({ code: 'INVALID_ARGUMENTS' });
    expect(await call('windows', {}, 't16-same')).toMatchObject({ outcome: 'done' });
    expect(await call('windows', {}, 't16-same')).toMatchObject({ code: 'REPLAYED' }); // case 12
    expect(asked.map((a) => a.operation.operation)).toEqual(['windows']);
    // the receipts hold the codes and never the typed text
    expect(JSON.stringify(receipts)).not.toContain('fake note');
    // the agent's own stop ends the container and nothing works after it (case 55 path)
    const began = Date.now();
    expect(await call('stop')).toMatchObject({ outcome: 'done' });
    await until(async () => (containerCount(runId) === 0 ? true : undefined), 5);
    process.stdout.write(`agent stop removed the container in ${String(Date.now() - began)} ms\n`);
    expect(await call('windows')).toMatchObject({ code: 'SESSION_ENDED' });
    expect(ends).toContain('agent');
  });

  it('kills a session while the user is still being asked, and the question ends with it', async () => {
    answers.action = true;
    const { call, runId, service } = build('kill', { hold: true });
    let listing = await call('windows');
    for (let tries = 0; tries < 30 && (listing.windows ?? []).length === 0; tries += 1) {
      await sleep(500);
      listing = await call('windows');
    }
    const pending = call('wait', { ms: 100 });
    await until(async () => (asked.at(-1)?.operation.operation === 'wait' ? true : undefined), 5);
    const began = Date.now();
    await service.stop('user');
    expect(await pending).toMatchObject({ outcome: 'refused', code: 'SESSION_ENDED' });
    process.stdout.write(`kill removed the container in ${String(Date.now() - began)} ms\n`);
    await until(async () => (containerCount(runId) === 0 ? true : undefined), 5);
    expect(service.state).toBe('idle');
    expect(ends).toContain('user');
  });
});
