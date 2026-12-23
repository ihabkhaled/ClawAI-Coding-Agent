import { createHash } from 'node:crypto';

import { vi } from 'vitest';

import { DesktopScreenService } from '../../src/services/desktop-screen-service';

import { makePng } from './png-fixture';

import type { DesktopReceipt, DesktopTarget } from '../../src/core/desktop-screen.types';
import type {
  DesktopActionRequest,
  DesktopScreenDependencies,
} from '../../src/services/desktop-screen.types';

// The numbers are the abuse cases of docs/plans/2026-11-28-desktop-computer-use.md, section 14.

export const IMAGE_ID = `sha256:${'a'.repeat(64)}`;
export const PNG = makePng(64, 36, () => [9, 9, 9]);
export const CONTAINER = {
  engine: 'docker' as const,
  resourceId: 'b'.repeat(64),
  ownerId: 'user-1',
  runId: 'session-1',
  workspaceId: 'workspace-1',
  labelsHash: IMAGE_ID,
};
export const WINDOW = {
  id: 'w1',
  app: 'demo',
  title: 'Demo',
  x: 0,
  y: 20,
  w: 600,
  h: 400,
  focused: true,
};

export function harness() {
  const world = {
    block: undefined as ReturnType<DesktopScreenDependencies['block']>,
    epochs: '1',
    now: 0,
    provider: 'P' as string | undefined,
    target: {
      known: true,
      windowId: 'w1',
      app: 'demo',
      title: 'Demo',
      role: 'entry',
      name: 'Notes',
      secure: false,
      editable: true,
    } satisfies DesktopTarget as DesktopTarget,
    windows: [WINDOW],
  };
  const sent: { operation: string; arguments_: unknown }[] = [];
  let lost: () => void = () => undefined;
  const driver = {
    request: vi.fn(async (operation: string, arguments_: unknown): Promise<unknown> => {
      sent.push({ operation, arguments_ });
      if (operation === 'hello') return { protocol: 1 };
      if (operation === 'probe') return world.target;
      if (operation === 'windows') return { windows: world.windows };
      if (operation === 'screenshot')
        return {
          png: PNG.toString('base64'),
          sha256: createHash('sha256').update(PNG).digest('hex'),
          width: 64,
          height: 36,
          redacted: true,
          blankedRegions: 1,
          blankedWindows: 0,
        };
      return {};
    }),
    onClosed: (listener: () => void) => {
      lost = listener;
    },
    close: vi.fn(),
  };
  const containers = {
    imageId: vi.fn(async () => IMAGE_ID),
    start: vi.fn(async () => CONTAINER),
    connect: vi.fn(() => driver),
    discard: vi.fn(async () => undefined),
  };
  const approvals = {
    consent: vi.fn(async (_request: unknown, _signal: AbortSignal) => true),
    provider: vi.fn(async () => true),
    action: vi.fn(async (_request: DesktopActionRequest, _signal: AbortSignal) => true),
    resume: vi.fn(async () => false),
  };
  const receipts: DesktopReceipt[] = [];
  const upload = vi.fn(async (): Promise<string | undefined> => 'file-1');
  const onEnded = vi.fn();
  const service = new DesktopScreenService({
    block: () => world.block,
    binding: (runId) => ({
      runId,
      accountId: 'user-1',
      backendUrl: 'https://example.test',
      workspaceId: 'workspace-1',
      image: 'clawai-desktop:local',
      allowTerminals: false,
      epochs: world.epochs,
    }),
    containers,
    approvals,
    vision: () =>
      world.provider === undefined ? undefined : { provider: world.provider, model: 'M' },
    upload,
    record: (receipt) => receipts.push(receipt),
    now: () => world.now,
    onState: () => undefined,
    onEnded,
    warn: () => undefined,
  });
  let calls = 0;
  const call = async (
    operation: string,
    arguments_: Record<string, unknown> = {},
    runId = 'run-1',
    invocationId = `invocation-${String((calls += 1))}`,
  ) => {
    world.now += 5_000;
    const output = await service.execute({
      operation,
      arguments: arguments_ as never,
      runId,
      invocationId,
    });
    return { ...output.structured, fileIds: output.fileIds } as Record<string, unknown>;
  };
  const acted = (): string[] =>
    sent.map(({ operation }) => operation).filter((name) => name !== 'hello' && name !== 'probe');
  return {
    acted,
    approvals,
    call,
    containers,
    driver,
    lose: () => {
      lost();
    },
    onEnded,
    receipts,
    sent,
    service,
    upload,
    world,
  };
}
