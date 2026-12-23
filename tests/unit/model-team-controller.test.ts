import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
}));

import { ModelTeamController } from '../../src/services/model-team-controller';

import type { ModelTeamReport } from '../../src/core/model-team.types';
import type { ModelTeamControllerPorts } from '../../src/services/model-team-controller.types';
import type { ModelTeamPanelState } from '../../src/services/model-team-wording.types';

const limits = { calls: 2, tokens: 120_000, rounds: 1, seconds: 60 };
const helper = { key: 'P:one', provider: 'P', displayName: 'One' };
const change = 'diff --git a/src/a.ts b/src/a.ts\n+new\n';

const report: ModelTeamReport = {
  finishedAt: '2026-12-23T00:00:00.000Z',
  task: '',
  primary: 'Primary',
  helpers: [{ ...helper, costClass: 'CHEAP', calls: 1, tokens: 50, findings: 1, rejected: 0 }],
  findings: [
    {
      id: 'F1',
      title: 'Off by one',
      severity: 'high',
      confidence: 'high',
      path: 'src/a.ts',
      line: 3,
      evidence: 'e',
      impact: 'i',
      fix: 'f',
      helper: 'One',
      round: 1,
      decision: 'accepted',
      reason: 'shown',
    },
  ],
  usage: { calls: 1, tokens: 90 },
  limits,
  rounds: 1,
  changedFiles: 1,
  omittedFiles: 0,
  truncated: false,
};

let shown: ModelTeamPanelState[];
let told: string[];
let account: string | undefined;
let currentChange: string | undefined;
const review = vi.fn<ModelTeamControllerPorts['review']>();
const record = vi.fn<ModelTeamControllerPorts['record']>();
const warn = vi.fn<ModelTeamControllerPorts['warn']>();

function controller(overrides: Partial<ModelTeamControllerPorts> = {}): ModelTeamController {
  return new ModelTeamController({
    settings: () => ({ enabled: true, helpers: [helper.key], limits }),
    session: (keys) =>
      account === undefined
        ? undefined
        : { accountId: account, primary: 'Primary', helpers: keys.length === 0 ? [] : [helper] },
    change: () => Promise.resolve(currentChange),
    isExcluded: () => false,
    review,
    show: (panel) => {
      shown.push(panel);
    },
    tell: (message) => {
      told.push(message);
    },
    record,
    warn,
    ...overrides,
  });
}

beforeEach(() => {
  shown = [];
  told = [];
  account = 'user-1';
  currentChange = change;
  review.mockReset().mockResolvedValue(report);
  record.mockReset().mockResolvedValue(undefined);
  warn.mockReset();
});

describe('ModelTeamController', () => {
  it('reviews a finished run, shows it and records it', async () => {
    const team = controller();
    await team.runFinished('Fix the loop');

    expect(review.mock.calls[0]?.[0]).toMatchObject({
      brief: { task: 'Fix the loop', changedPaths: ['src/a.ts'] },
      helpers: [helper],
      limits,
    });
    expect(shown.map((panel) => panel.running)).toEqual([true, false]);
    expect(team.panel.status).toBe('Review finished: 1 accepted, 0 rejected, 0 deferred.');
    expect(record).toHaveBeenCalledWith('user-1', report);
    expect(team.fixText()).toContain('src/a.ts:3 Off by one');
  });

  it('does nothing at all while it is off', async () => {
    const readChange = vi.fn(() => Promise.resolve(currentChange));
    const team = controller({
      settings: () => ({ enabled: false, helpers: [helper.key], limits }),
      change: readChange,
    });
    team.runStarted();
    await team.runFinished('x');
    expect(readChange).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
    await team.reviewNow();
    expect(told).toEqual(['Set up the model team first.']);
  });

  it('spends nothing on a run that changed nothing, although older changes are there', async () => {
    const team = controller();
    team.runStarted();
    await team.runFinished('What does this do?');
    expect(review).not.toHaveBeenCalled();
    expect(shown).toEqual([]);
  });

  it('reviews once when two runs finish at the same moment', async () => {
    const team = controller();
    await Promise.all([team.runFinished('a'), team.runFinished('b')]);
    expect(review).toHaveBeenCalledOnce();
  });

  it('says why a review the user asked for cannot start', async () => {
    const team = controller();
    currentChange = undefined;
    await team.reviewNow();
    currentChange = '';
    await team.reviewNow();
    account = undefined;
    await team.reviewNow();
    expect(told).toEqual([
      'The model team needs the top folder of a git repository.',
      'There are no changes to review.',
      'The model team needs a signed-in account and a trusted workspace.',
    ]);
    expect(review).not.toHaveBeenCalled();
  });

  it('never fails the run when the review itself breaks', async () => {
    review.mockRejectedValue(new Error('broken'));
    const team = controller();
    await expect(team.runFinished('x')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    expect(told).toEqual([]);
    expect(team.panel.visible).toBe(false);
  });

  it('stops the review and drops its result when the account changes', async () => {
    const team = controller();
    review.mockImplementation(({ signal }) => {
      account = 'user-2';
      team.forget();
      expect(signal.aborted).toBe(true);
      return Promise.resolve(report);
    });
    await team.runFinished('x');
    expect(record).not.toHaveBeenCalled();
    expect(team.fixText()).toBeUndefined();
    expect(team.panel.visible).toBe(false);
  });

  it('hides the panel on dismiss', async () => {
    const team = controller();
    await team.reviewNow();
    team.dismiss();
    expect(team.panel.visible).toBe(false);
  });
});
