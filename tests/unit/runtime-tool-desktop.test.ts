import { afterEach, describe, expect, it, vi } from 'vitest';

import { DESKTOP_SCREEN_TOOL_NAME } from '../../src/core/desktop-screen.constants';
import {
  DesktopToolExecutor,
  desktopToolDefinition,
} from '../../src/infrastructure/desktop-tool-executor';
import {
  attachDesktopScreen,
  desktopToolRegistrations,
} from '../../src/services/desktop-screen-registry';
import { RuntimeToolRouter } from '../../src/services/runtime-tool-router';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { DesktopScreenService } from '../../src/services/desktop-screen-service';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function invocation(
  operation: string,
  args: Record<string, unknown> = {},
  toolName: string = DESKTOP_SCREEN_TOOL_NAME,
): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:desktop',
    runId: 'runtime:desktop',
    turnId: 'turn:desktop',
    toolName,
    toolVersion: '1.0.0',
    operation,
    arguments: args,
    targetId: 'target:desktop',
    epochs,
    idempotencyKey: 'idempotency:desktop',
    requestedAt: '2026-09-09T12:00:00.000Z',
  } as ToolInvocation;
}

function fakeService(
  execute: (call: ToolInvocation, signal?: AbortSignal) => Promise<unknown> = async (call) => ({
    structured: { operation: call.operation },
  }),
): { service: DesktopScreenService; execute: ReturnType<typeof vi.fn> } {
  const spy = vi.fn(execute);
  return { service: { execute: spy } as unknown as DesktopScreenService, execute: spy };
}

describe('desktop tool registration', () => {
  const detach: (() => void)[] = [];
  afterEach(() => {
    for (const fn of detach.splice(0)) fn();
  });

  it('registers nothing while the build switch is off, so the model never hears of it', () => {
    expect(desktopToolRegistrations(false)).toEqual([]);
  });

  it('registers exactly the desktop tool once the switch is on', () => {
    const registrations = desktopToolRegistrations(true);

    expect(registrations).toHaveLength(1);
    expect(registrations[0]?.definition).toBe(desktopToolDefinition);
    expect(registrations[0]?.definition.name).toBe(DESKTOP_SCREEN_TOOL_NAME);
  });

  it('case 21: is left out of the catalog while the service says it is blocked', () => {
    let reason: 'PLAN_MODE' | undefined = 'PLAN_MODE';
    const service = { blockedBy: () => reason } as unknown as DesktopScreenService;
    detach.push(attachDesktopScreen(service));
    const router = new RuntimeToolRouter(desktopToolRegistrations(true), {} as never);

    expect(router.definitions()).toEqual([]);
    reason = undefined;
    expect(router.definitions()).toEqual([desktopToolDefinition]);
  });

  it('case 21: is left out of the catalog while no service is attached', () => {
    const router = new RuntimeToolRouter(desktopToolRegistrations(true), {} as never);

    expect(router.definitions()).toEqual([]);
  });

  it('refuses a call while no service is attached', async () => {
    const [registration] = desktopToolRegistrations(true);

    await expect(registration?.executor.execute(invocation('windows'))).rejects.toThrow(
      /Desktop control is not available/u,
    );
  });

  it('reaches the attached service with the invocation and the abort signal', async () => {
    const { service, execute } = fakeService();
    detach.push(attachDesktopScreen(service));
    const [registration] = desktopToolRegistrations(true);
    const controller = new AbortController();
    const call = invocation('click', { x: 4, y: 9, frameId: 'f1' });

    const output = await registration?.executor.execute(call, controller.signal);

    expect(execute).toHaveBeenCalledWith(call, controller.signal);
    expect(output).toEqual({ structured: { operation: 'click' } });
  });

  it('stops reaching the service once it is detached', async () => {
    const { service, execute } = fakeService();
    const stop = attachDesktopScreen(service);
    const [registration] = desktopToolRegistrations(true);
    stop();

    await expect(registration?.executor.execute(invocation('windows'))).rejects.toThrow(
      /not available/u,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('keeps a newer service attached when an older one detaches late', async () => {
    const older = fakeService();
    const newer = fakeService();
    const stopOlder = attachDesktopScreen(older.service);
    detach.push(attachDesktopScreen(newer.service));
    stopOlder();
    const [registration] = desktopToolRegistrations(true);

    await registration?.executor.execute(invocation('tree'));

    expect(newer.execute).toHaveBeenCalledTimes(1);
    expect(older.execute).not.toHaveBeenCalled();
  });
});

describe('DesktopToolExecutor', () => {
  it('sends every operation it advertises to the service with its arguments', async () => {
    const { service, execute } = fakeService();
    const executor = new DesktopToolExecutor(() => service);

    for (const operation of desktopToolDefinition.operations) {
      const args = { marker: operation };
      await executor.execute(invocation(operation, args));
      expect(execute).toHaveBeenLastCalledWith(
        expect.objectContaining({ operation, arguments: args }),
        undefined,
      );
    }
    expect(execute).toHaveBeenCalledTimes(desktopToolDefinition.operations.length);
  });

  it('reads the service on every call, so one that starts later is found', async () => {
    const holder: { current?: DesktopScreenService } = {};
    const executor = new DesktopToolExecutor(() => holder.current);
    await expect(executor.execute(invocation('windows'))).rejects.toThrow(/not available/u);

    const { service, execute } = fakeService();
    holder.current = service;
    await executor.execute(invocation('windows'));

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('refuses an invocation aimed at another tool without touching the service', async () => {
    const { service, execute } = fakeService();

    await expect(
      new DesktopToolExecutor(() => service).execute(invocation('windows', {}, 'workspace.files')),
    ).rejects.toThrow(/Unknown desktop tool/u);
    expect(execute).not.toHaveBeenCalled();
  });

  it('passes a failed result through as the service returned it, not as a throw', async () => {
    const failure = { structured: { ok: false, error: 'refused: password field' } };
    const { service } = fakeService(async () => failure);

    await expect(
      new DesktopToolExecutor(() => service).execute(invocation('type', { text: 'x' })),
    ).resolves.toBe(failure);
  });

  it('lets a service error reach the dispatcher, which turns it into a tool failure', async () => {
    const { service } = fakeService(async () => {
      throw new Error('container gone');
    });

    await expect(
      new DesktopToolExecutor(() => service).execute(invocation('screenshot')),
    ).rejects.toThrow('container gone');
  });
});
