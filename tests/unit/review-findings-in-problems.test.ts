import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Finding } from '../../src/core/findings';

interface ProblemLike {
  readonly message: string;
  readonly severity: number;
  readonly range: { readonly startLine: number };
  source?: string;
  code?: string;
}

const collection = vi.hoisted(() => ({
  set: vi.fn(),
  delete: vi.fn(),
  clear: vi.fn(),
  dispose: vi.fn(),
}));

const executeCommand = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  languages: { createDiagnosticCollection: () => collection },
  commands: { executeCommand },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  CodeActionKind: { QuickFix: 'quickfix' },
  Range: class {
    constructor(readonly startLine: number) {}
  },
  Diagnostic: class {
    source?: string;
    code?: string;
    constructor(
      readonly range: unknown,
      readonly message: string,
      readonly severity: number,
    ) {}
  },
  CodeAction: class {
    command?: unknown;
    diagnostics?: unknown;
    constructor(
      readonly title: string,
      readonly kind: string,
    ) {}
  },
}));

const { ReviewProblemsPublisher } =
  await import('../../src/infrastructure/review-problems-publisher');
const { ReviewFindingCodeActionsProvider } =
  await import('../../src/services/review-finding-code-actions');

const first: Finding = {
  title: 'First',
  severity: 'critical',
  confidence: 'high',
  path: 'src/a.ts',
  line: 3,
  detail: 'why',
  remediation: 'how',
};
const second: Finding = { ...first, title: 'Second', severity: 'low', line: 9 };

let folder = 'one';

function published(): ProblemLike[] {
  return collection.set.mock.calls.at(-1)?.[1] as ProblemLike[];
}

function publisher() {
  return new ReviewProblemsPublisher({
    resolve: (path) => `${folder}/${path}` as never,
  });
}

describe('review findings in the Problems panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    folder = 'one';
  });

  it('shows file, line and severity', () => {
    publisher().publish([first, second]);
    expect(collection.set.mock.calls.at(-1)?.[0]).toBe('one/src/a.ts');
    expect(published().map((item) => [item.message, item.severity, item.range.startLine])).toEqual([
      ['First: why', 0, 2],
      ['Second: why', 2, 8],
    ]);
  });

  it('dismisses one finding in the folder it was published for', () => {
    const problems = publisher();
    problems.publish([first, second]);
    folder = 'two';
    problems.dismiss('src/a.ts:3:first');
    expect(collection.set.mock.calls.at(-1)?.[0]).toBe('one/src/a.ts');
    expect(published().map((item) => item.message)).toEqual(['Second: why']);
    expect(problems.find('src/a.ts:3:first')).toBeUndefined();
    expect(problems.find('src/a.ts:9:second')).toEqual(second);
  });

  it('forgets everything on clear', () => {
    const problems = publisher();
    problems.publish([first]);
    problems.clear();
    expect(collection.clear).toHaveBeenCalledOnce();
    expect(problems.find('src/a.ts:3:first')).toBeUndefined();
  });

  it('tells the palette whether any finding is left, so "Clear" shows only then', () => {
    const problems = publisher();
    problems.publish([first, second]);
    expect(executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.reviewFindingsExist',
      true,
    );
    problems.dismiss('src/a.ts:3:first');
    expect(executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.reviewFindingsExist',
      true,
    );
    problems.dismiss('src/a.ts:9:second');
    expect(executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.reviewFindingsExist',
      false,
    );
    problems.publish([first]);
    problems.clear();
    expect(executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.reviewFindingsExist',
      false,
    );
  });

  it('offers a fix run and a dismissal on a finding, and nothing on other problems', () => {
    publisher().publish([first]);
    const diagnostics = [...published(), { source: 'ts', code: '2322' }];
    const actions = new ReviewFindingCodeActionsProvider().provideCodeActions(
      {} as never,
      {} as never,
      { diagnostics } as never,
    );
    expect(actions.map((action) => [action.command?.command, action.command?.arguments])).toEqual([
      ['clawAI.fixReviewFinding', ['src/a.ts:3:first']],
      ['clawAI.dismissReviewFinding', ['src/a.ts:3:first']],
    ]);
  });
});
