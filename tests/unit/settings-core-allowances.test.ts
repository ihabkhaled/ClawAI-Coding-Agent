import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(
  (): { user: Record<string, unknown>; repository: Record<string, unknown> } => ({
    user: {},
    repository: {},
  }),
);
const captured = vi.hoisted(
  (): {
    reviewer: Record<string, unknown> | undefined;
    next: Record<string, unknown> | undefined;
  } => ({
    reviewer: undefined,
    next: undefined,
  }),
);
const info = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  StatusBarAlignment: { Right: 2 },
  window: {
    createStatusBarItem: () => ({ show: vi.fn(), hide: vi.fn(), dispose: vi.fn() }),
    showInformationMessage: info,
  },
  workspace: {
    isTrusted: true,
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: settings.user[key],
        workspaceValue: settings.repository[key],
      }),
    }),
  },
}));
vi.mock('../../src/core/auto-review', () => ({
  AutoReviewer: class AutoReviewer {
    review = vi.fn();
    constructor(dependencies: Record<string, unknown>) {
      captured.reviewer = dependencies;
    }
  },
}));
vi.mock('../../src/services/next-prompt-service', () => ({
  NextPromptService: class NextPromptService {
    constructor(ports: Record<string, unknown>) {
      captured.next = ports;
    }
    dispose = vi.fn();
  },
}));

import { NEXT_PROMPT_USAGE_KEY } from '../../src/core/next-prompt.constants';
import { registerNextPrompt } from '../../src/services/features/next-prompt-feature';
import { ReviewedAutoModeService } from '../../src/services/reviewed-auto-mode-service';
import { REVIEWED_AUTO_MODE_USAGE_KEY } from '../../src/services/reviewed-auto-mode.constants';

function memento() {
  const store = new Map<string, unknown>();
  return {
    store,
    get: (key: string) => store.get(key),
    update: (key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    },
  };
}

function takes(take: () => boolean, attempts: number): number {
  let granted = 0;
  for (let index = 0; index < attempts; index += 1) if (take()) granted += 1;
  return granted;
}

beforeEach(() => {
  settings.user = {};
  settings.repository = {};
  captured.reviewer = undefined;
  captured.next = undefined;
  info.mockClear();
});

describe('clawAI.reviewedAutoMode.maxQuestionsPerDay', () => {
  function reviewerAllowance() {
    const globalState = memento();
    const host = {
      context: { globalState },
      state: { snapshot: { connected: false, user: undefined, models: [] } },
    };
    new ReviewedAutoModeService(host as never);
    const mayAsk = captured.reviewer?.mayAsk as () => boolean;
    return { mayAsk, globalState };
  }

  it('stops questions at the limit the user set, and counts them in the store', () => {
    settings.user['reviewedAutoMode.maxQuestionsPerDay'] = 3;
    const { mayAsk, globalState } = reviewerAllowance();
    expect(takes(mayAsk, 10)).toBe(3);
    expect(globalState.store.has(REVIEWED_AUTO_MODE_USAGE_KEY)).toBe(true);
  });

  it('tells the person once when the day is used up', () => {
    settings.user['reviewedAutoMode.maxQuestionsPerDay'] = 1;
    const { mayAsk } = reviewerAllowance();
    mayAsk();
    expect(info).not.toHaveBeenCalled();
    mayAsk();
    mayAsk();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('uses 200 when the value is invalid', () => {
    for (const bad of [0, -5, 5001, 2.5, '10', null]) {
      settings.user['reviewedAutoMode.maxQuestionsPerDay'] = bad;
      const { mayAsk } = reviewerAllowance();
      expect(takes(mayAsk, 205)).toBe(200);
    }
  });

  it('ignores a repository value', () => {
    settings.repository['reviewedAutoMode.maxQuestionsPerDay'] = 5000;
    const { mayAsk } = reviewerAllowance();
    expect(takes(mayAsk, 205)).toBe(200);
  });
});

describe('clawAI.suggestNextPrompt and suggestNextPromptMaxPerDay', () => {
  function ports() {
    const globalState = memento();
    registerNextPrompt({
      context: { globalState },
      state: { subscribe: () => () => undefined, snapshot: {} },
      chatView: { extras: { on: () => ({ dispose: vi.fn() }) } },
    } as never);
    return {
      enabled: captured.next?.enabled as () => boolean,
      takeDaily: captured.next?.takeDaily as () => boolean,
      globalState,
    };
  }

  it('is off by default and on only for a user true', () => {
    expect(ports().enabled()).toBe(false);
    settings.user.suggestNextPrompt = 'yes';
    expect(ports().enabled()).toBe(false);
    settings.user.suggestNextPrompt = true;
    expect(ports().enabled()).toBe(true);
  });

  it('is not turned on by a repository value', () => {
    settings.repository.suggestNextPrompt = true;
    expect(ports().enabled()).toBe(false);
  });

  it('stops asking at the user daily cap and records the use', () => {
    settings.user.suggestNextPromptMaxPerDay = 4;
    const { takeDaily, globalState } = ports();
    expect(takes(takeDaily, 10)).toBe(4);
    expect(globalState.store.has(NEXT_PROMPT_USAGE_KEY)).toBe(true);
  });

  it('uses 50 when the cap is invalid or only set by a repository', () => {
    for (const bad of [0, 1001, 1.5, '5', undefined]) {
      settings.user.suggestNextPromptMaxPerDay = bad;
      settings.repository.suggestNextPromptMaxPerDay = 1;
      expect(takes(ports().takeDaily, 60)).toBe(50);
    }
  });
});
