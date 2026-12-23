import { describe, expect, it, vi } from 'vitest';

import { MediaCreationError } from '../../src/backend/media-creation-error';
import { readMediaRow } from '../../src/core/media-creation-reply';
import { MEDIA_FILE_TYPES } from '../../src/core/media-creation.constants';
import { readOptInToolValues } from '../../src/core/opt-in-tool-settings';
import { classifiedOperation } from '../../src/core/runtime/runtime-operation-classification';
import {
  MediaCreationToolExecutor,
  mediaCreationToolDefinition,
} from '../../src/infrastructure/media-creation-tool-executor';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { JPEG, MEDIA_MODELS, mediaModel } from '../helpers/media-creation';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type {
  MediaWorkspace,
  MediaWrite,
} from '../../src/infrastructure/media-creation-flow.types';

const ARGS = { model: mediaModel('image').id, prompt: 'A lighthouse', path: 'art/a.png' };
const MADE = {
  bytes: JPEG,
  type: MEDIA_FILE_TYPES.jpeg,
  row: readMediaRow({ status: 'COMPLETED', model: 'gemini-2.5-flash-image' }),
};

function invocation(operation: string, args: object = ARGS): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:media',
    runId: 'runtime:media',
    turnId: 'turn:media',
    toolName: 'workspace.create-media',
    toolVersion: '1.0.0',
    operation,
    arguments: args as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:media',
    requestedAt: '2026-12-23T00:00:00.000Z',
  };
}

function setup(on = true, workspace: Partial<MediaWorkspace> = {}) {
  const create = vi.fn(() => Promise.resolve(MADE));
  const write = vi.fn((_input: MediaWrite) => Promise.resolve());
  const executor = new MediaCreationToolExecutor(
    {
      media: { models: () => Promise.resolve(MEDIA_MODELS), create },
      workspace: {
        isTrusted: () => true,
        exists: () => Promise.resolve(false),
        write,
        ...workspace,
      },
    },
    () => on,
  );
  const run = (operation: string, args?: object) => executor.execute(invocation(operation, args));
  return { create, write, run };
}

describe('workspace.create-media in the editor', () => {
  it('saves the file under a name that matches its content', async () => {
    const { run, write } = setup();
    const { structured } = await run('image');
    expect(structured).toMatchObject({ created: true, saved: 'art/a.jpg' });
    expect(write.mock.calls[0]?.[0]).toEqual({
      rootKey: 'workspace-1',
      path: 'art/a.jpg',
      mimeType: 'image/jpeg',
      bytes: JPEG,
    });
  });

  it('lists the models without making anything', async () => {
    const { run, create } = setup();
    const { structured } = await run('models', {});
    expect(JSON.stringify(structured)).toContain(ARGS.model);
    expect(create).not.toHaveBeenCalled();
  });

  it('does nothing while the setting of the user is off', async () => {
    const { run, create } = setup(false);
    await expect(run('image')).rejects.toThrow('clawAI.tools.mediaCreationEnabled');
    await expect(run('models', {})).rejects.toThrow('is off');
    expect(create).not.toHaveBeenCalled();
    expect(readOptInToolValues(() => 'true').mediaCreationEnabled).toBeUndefined();
    expect(readOptInToolValues(() => true).mediaCreationEnabled).toBe(true);
  });

  it('checks everything it can before the plan is used', async () => {
    const cases: [Partial<MediaWorkspace>, string, object][] = [
      [{ exists: (_root, path) => Promise.resolve(path === 'art/a.jpg') }, 'image', ARGS],
      [{ isTrusted: () => false }, 'image', ARGS],
      [{}, 'image', { ...ARGS, path: '../a.png' }],
      [{}, 'image', { ...ARGS, model: 'GEMINI/unknown' }],
      [{}, 'image', { ...ARGS, seconds: 5 }],
      [{}, 'video', { ...ARGS, path: 'a.mp4' }],
      [{}, 'image', { ...ARGS, approved: true }],
    ];
    for (const [workspace, operation, args] of cases) {
      const { run, create, write } = setup(true, workspace);
      await expect(run(operation, args)).rejects.toThrow();
      expect(create).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('does not save when the trust was withdrawn meanwhile', async () => {
    let trusted = true;
    const { run, create, write } = setup(true, { isTrusted: () => trusted });
    create.mockImplementation(() => {
      trusted = false;
      return Promise.resolve(MADE);
    });
    // The file was made and paid for, so the result says so and tells the model not to make it again.
    await expect(run('image')).resolves.toMatchObject({
      structured: { created: false, reason: 'SAVE_FAILED', doNotCreateAgain: true },
    });
    expect(write).not.toHaveBeenCalled();
  });

  it('returns a refusal as an answer, once', async () => {
    const { run, create, write } = setup();
    create.mockRejectedValue(new MediaCreationError('REFUSED', 'Refused.'));
    const { structured } = await run('image');
    expect(structured).toEqual({ created: false, reason: 'REFUSED', detail: 'Refused.' });
    expect(create).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('the approval of workspace.create-media', () => {
  const asked = async (
    mode: 'PLAN' | 'ASK' | 'AUTO_EDIT' | 'AUTONOMOUS_SCOPED',
    operation: string,
  ): Promise<number> => {
    const approve = vi.fn(() => Promise.resolve(true));
    const adapter = new RuntimePolicyV2Adapter(
      {
        accountId: () => 'account:test',
        backendOrigin: () => 'https://claw.local',
        workspaceId: () => 'workspace:test',
        workspaceRoot: () => 'D:/workspace',
        mode: () => mode,
        workspaceTrusted: () => true,
        userPresent: () => true,
        organizationPolicy: () => undefined,
        approve,
      },
      {
        load: () =>
          Promise.resolve({
            deniedEffects: [],
            maximumRisk: 'R4',
            requireApproval: [],
            rules: [],
          }),
      },
    );
    await adapter.evaluate(invocation(operation));
    await adapter.evaluate(invocation(operation));
    return approve.mock.calls.length;
  };

  it('is asked for every file, in every mode that allows one', async () => {
    for (const operation of ['image', 'audio', 'video']) {
      expect(await asked('PLAN', operation)).toBe(0);
      for (const mode of ['ASK', 'AUTO_EDIT', 'AUTONOMOUS_SCOPED'] as const) {
        expect(await asked(mode, operation), `${mode} ${operation}`).toBe(2);
      }
    }
  });

  it('has a classification for every operation', () => {
    for (const operation of mediaCreationToolDefinition.operations) {
      expect(classifiedOperation(mediaCreationToolDefinition.name, operation)).toBeDefined();
    }
  });
});
