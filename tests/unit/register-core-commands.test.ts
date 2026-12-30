import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (...arguments_: unknown[]) => unknown;

const commandsMock = vi.hoisted(() => ({
  registerCommand: vi.fn((id: string, handler: Handler) => ({
    id,
    handler,
    dispose: vi.fn(),
  })),
}));

vi.mock('vscode', () => ({ commands: commandsMock }));

const { registerCoreCommands } = await import('../../src/services/register-core-commands');

type Fn = ReturnType<typeof vi.fn>;

function method(): Fn {
  return vi.fn(() => Promise.resolve());
}

function makeFakes() {
  const commandNames = [
    'initializeWorkspace',
    'refreshModels',
    'selectModel',
    'undoLastEdit',
    'exportTranscript',
    'showSessionRecap',
    'sendFeedback',
    'searchRunHistory',
    'showUsage',
    'createCheckpoint',
    'restoreCheckpoint',
    'rewindConversation',
    'askSideQuestion',
    'compactConversation',
    'selectOutputStyle',
    'toggleFocusView',
    'renameChat',
    'archiveChat',
    'deleteChat',
    'browseArchivedChats',
  ] as const;
  const commands = Object.fromEntries(commandNames.map((name) => [name, method()])) as Record<
    (typeof commandNames)[number],
    Fn
  >;
  const coordinator = {
    openChat: method(),
    logout: method(),
    ask: method(),
    compareModels: method(),
    runEditWorkflow: method(),
    runReadOnlyWorkflow: method(),
    cancel: method(),
    commands,
    automation: { manageScheduledTasks: method(), runSavedWorkflow: method() },
  };
  const logger: { show: Fn } = { show: vi.fn() };
  const globalContext: { open: Fn } = { open: vi.fn(() => Promise.resolve()) };
  const context = { subscriptions: [] as unknown[] };
  return { coordinator, logger, globalContext, context, commands };
}

type Fakes = ReturnType<typeof makeFakes>;

let fakes: Fakes;
let handlers: Map<string, Handler>;
let registeredIds: string[];

function run(id: string, ...arguments_: unknown[]): unknown {
  const handler = handlers.get(id);
  if (!handler) throw new Error(`command not registered: ${id}`);
  return handler(...arguments_);
}

/** Every method on every fake except `except` must not have been called. */
function expectOnlyCalled(called: Fn): void {
  const { automation, ...topLevel } = fakes.coordinator;
  const all: Fn[] = [
    ...Object.values(topLevel).filter((value): value is Fn => vi.isMockFunction(value)),
    ...Object.values(fakes.commands),
    ...Object.values(automation),
    fakes.logger.show,
    fakes.globalContext.open,
  ];
  for (const fn of all) {
    if (fn === called) expect(fn).toHaveBeenCalledTimes(1);
    else expect(fn).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  commandsMock.registerCommand.mockClear();
  fakes = makeFakes();
  registerCoreCommands(
    fakes.context as never,
    fakes.coordinator as never,
    fakes.logger as never,
    fakes.globalContext as never,
  );
  handlers = new Map(
    commandsMock.registerCommand.mock.calls.map(([id, handler]) => [id, handler] as const),
  );
  registeredIds = commandsMock.registerCommand.mock.calls.map(([id]) => id);
});

describe('registerCoreCommands registration', () => {
  it('registers every id exactly once', () => {
    expect(new Set(registeredIds).size).toBe(registeredIds.length);
    expect(registeredIds.length).toBeGreaterThan(30);
  });

  it('pushes every disposable onto context.subscriptions in registration order', () => {
    expect(fakes.context.subscriptions).toHaveLength(registeredIds.length);
    expect((fakes.context.subscriptions as { id: string }[]).map((entry) => entry.id)).toEqual(
      registeredIds,
    );
  });

  it('only registers ids that package.json declares as commands', () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf8')) as {
      contributes: { commands: { command: string }[] };
    };
    const declared = new Set(manifest.contributes.commands.map((entry) => entry.command));
    const missing = registeredIds.filter((id) => !declared.has(id));
    expect(missing).toEqual([]);
  });

  it('returns the handler result so an async failure reaches VS Code', async () => {
    const failure = new Error('boom');
    fakes.commands.refreshModels.mockRejectedValueOnce(failure);
    await expect(run('clawAI.refreshModels')).rejects.toBe(failure);

    const value = Promise.resolve('done');
    fakes.commands.exportTranscript.mockReturnValueOnce(value);
    expect(run('clawAI.exportTranscript')).toBe(value);

    const askFailure = new Error('ask failed');
    fakes.coordinator.ask.mockRejectedValueOnce(askFailure);
    await expect(run('clawAI.askWorkspace')).rejects.toBe(askFailure);
  });
});

describe('context-mode workflow commands', () => {
  it("'clawAI.askWorkspace' asks with the workspace context", async () => {
    await run('clawAI.askWorkspace');
    expect(fakes.coordinator.ask).toHaveBeenCalledWith('workspace');
    expectOnlyCalled(fakes.coordinator.ask);
  });

  it("'clawAI.generatePlan' runs the read-only plan workflow on the workspace", async () => {
    await run('clawAI.generatePlan');
    expect(fakes.coordinator.runReadOnlyWorkflow).toHaveBeenCalledWith('plan', 'workspace');
    expectOnlyCalled(fakes.coordinator.runReadOnlyWorkflow);
  });
});

describe('workspace and global context commands', () => {
  it("'clawAI.initializeWorkspace' initializes the workspace", async () => {
    await run('clawAI.initializeWorkspace');
    expect(fakes.commands.initializeWorkspace).toHaveBeenCalledWith();
    expectOnlyCalled(fakes.commands.initializeWorkspace);
  });

  it("'clawAI.openGlobalRules' opens the rules file", async () => {
    await run('clawAI.openGlobalRules');
    expect(fakes.globalContext.open).toHaveBeenCalledWith('rules');
    expectOnlyCalled(fakes.globalContext.open);
  });

  it("'clawAI.openGlobalSkills' opens the skills file", async () => {
    await run('clawAI.openGlobalSkills');
    expect(fakes.globalContext.open).toHaveBeenCalledWith('skills');
    expectOnlyCalled(fakes.globalContext.open);
  });
});

describe('model commands', () => {
  it("'clawAI.refreshModels' refreshes the model list", async () => {
    await run('clawAI.refreshModels');
    expect(fakes.commands.refreshModels).toHaveBeenCalledWith();
    expectOnlyCalled(fakes.commands.refreshModels);
  });

  it("'clawAI.selectModel' passes a string model key through", async () => {
    await run('clawAI.selectModel', 'claude-sonnet');
    expect(fakes.commands.selectModel).toHaveBeenCalledWith('claude-sonnet');
    expectOnlyCalled(fakes.commands.selectModel);
  });

  it.each([[42], [{ key: 'x' }], [null], [undefined], [['a']]])(
    "'clawAI.selectModel' turns the non-string %j into undefined",
    async (value) => {
      await run('clawAI.selectModel', value);
      expect(fakes.commands.selectModel).toHaveBeenCalledWith(undefined);
    },
  );
});

describe('simple coordinator.commands wiring', () => {
  const table: [string, keyof Fakes['commands']][] = [
    ['clawAI.undoLastEdit', 'undoLastEdit'],
    ['clawAI.exportTranscript', 'exportTranscript'],
    ['clawAI.showSessionRecap', 'showSessionRecap'],
    ['clawAI.createCheckpoint', 'createCheckpoint'],
    ['clawAI.restoreCheckpoint', 'restoreCheckpoint'],
    ['clawAI.askSideQuestion', 'askSideQuestion'],
    ['clawAI.compactConversation', 'compactConversation'],
    ['clawAI.selectOutputStyle', 'selectOutputStyle'],
    ['clawAI.toggleFocusView', 'toggleFocusView'],
    ['clawAI.browseArchivedChats', 'browseArchivedChats'],
    ['clawAI.searchRunHistory', 'searchRunHistory'],
    ['clawAI.sendFeedback', 'sendFeedback'],
  ];

  it.each(table)('%s calls only coordinator.commands.%s', async (id, name) => {
    await run(id);
    expect(fakes.commands[name]).toHaveBeenCalledWith();
    expectOnlyCalled(fakes.commands[name]);
  });
});

describe('rewind, automation and logs', () => {
  it("'clawAI.rewindConversation' passes its argument through unchanged", async () => {
    const argument = { messageId: 'm-7' };
    await run('clawAI.rewindConversation', argument);
    expect(fakes.commands.rewindConversation).toHaveBeenCalledWith(argument);
    expect(fakes.commands.rewindConversation.mock.calls[0]?.[0]).toBe(argument);
    expectOnlyCalled(fakes.commands.rewindConversation);
  });

  it.each([
    ['clawAI.renameChat', 'renameChat'],
    ['clawAI.archiveChat', 'archiveChat'],
    ['clawAI.deleteChat', 'deleteChat'],
  ] as const)("'%s' passes the History row it was taken on", async (command, name) => {
    const row = { command: { arguments: ['thread-1'] } };
    await run(command, row);
    expect(fakes.commands[name]).toHaveBeenCalledWith(row);
    expectOnlyCalled(fakes.commands[name]);
  });

  it("'clawAI.rewindConversation' works with no argument", async () => {
    await run('clawAI.rewindConversation');
    expect(fakes.commands.rewindConversation).toHaveBeenCalledWith(undefined);
  });

  it("'clawAI.manageScheduledTasks' opens the scheduled task manager", async () => {
    await run('clawAI.manageScheduledTasks');
    expectOnlyCalled(fakes.coordinator.automation.manageScheduledTasks);
  });

  it("'clawAI.runSavedWorkflow' runs a saved workflow", async () => {
    await run('clawAI.runSavedWorkflow');
    expectOnlyCalled(fakes.coordinator.automation.runSavedWorkflow);
  });

  it("'clawAI.showLogs' shows the logger and returns nothing", () => {
    const result = run('clawAI.showLogs');
    expect(result).toBeUndefined();
    expect(fakes.logger.show).toHaveBeenCalledTimes(1);
    expectOnlyCalled(fakes.logger.show);
  });
});
