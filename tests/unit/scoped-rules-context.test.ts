import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MAX_RUNTIME_JSON_ENTRIES } from '../../src/core/runtime/runtime-json-value';
import { ScopedRulesRun } from '../../src/sdk/scoped-rules-run';
import { SCOPED_RULES_RESULT_FIELD } from '../../src/sdk/scoped-rules.constants';
import {
  scopedRulesFor,
  scopedRulesRuntime,
  useScopedRulesSource,
} from '../../src/services/scoped-rules-context';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { RuntimeToolExecutorPort } from '../../src/services/runtime-tool-dispatcher';

let workspace = '';
const registered: { dispose(): void }[] = [];

function put(relative: string, content: string): void {
  const target = path.join(workspace, ...relative.split('/'));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function source(openFiles: readonly string[] = []) {
  const handle = useScopedRulesSource({
    start: (root) => ({ rules: new ScopedRulesRun(root), openFiles }),
  });
  registered.push(handle);
  return handle;
}

/** Only the three fields the rules read; the dispatcher's full shape is not needed here. */
function invocation(filePath: string): ToolInvocation {
  return {
    toolName: 'workspace.files',
    operation: 'read',
    arguments: { path: filePath },
  } as unknown as ToolInvocation;
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'clawai-rules-ctx-'));
  put('.clawai/rules/all.md', 'Everywhere rule');
  put('.clawai/rules/docs.md', '---\npaths: docs/**\n---\nDocs rule');
});

afterEach(() => {
  for (const handle of registered.splice(0)) handle.dispose();
  rmSync(workspace, { recursive: true, force: true });
});

describe('scopedRulesFor', () => {
  it('is empty when no feature is registered', () => {
    expect(scopedRulesFor(workspace, 'fix @docs/a.md')).toBe('');
  });

  it('gives the rules for the files the request names and the files that are open', () => {
    source(['docs/open.md']);
    const text = scopedRulesFor(workspace, 'hello');
    expect(text).toContain('Everywhere rule');
    expect(text).toContain('Docs rule');
  });

  it('is empty again once the feature is disposed', () => {
    const handle = source();
    handle.dispose();
    expect(scopedRulesFor(workspace, 'hello')).toBe('');
  });

  it('is empty when the source says the folder may not be used', () => {
    registered.push(useScopedRulesSource({ start: () => undefined }));
    expect(scopedRulesFor(workspace, 'hello')).toBe('');
  });
});

describe('scopedRulesRuntime', () => {
  it('is empty with no folder and with no source', () => {
    expect(scopedRulesRuntime('hello', () => undefined).preamble()).toBe('');
    expect(scopedRulesRuntime('hello', () => workspace).preamble()).toBe('');
  });

  it('adds rules to a tool result the first time a file is touched', async () => {
    source();
    const runtime = scopedRulesRuntime('hello', () => workspace);
    expect(runtime.preamble()).toContain('Everywhere rule');
    const inner: RuntimeToolExecutorPort = {
      execute: () => Promise.resolve({ structured: { ok: true } }),
    };
    const executor = runtime.executor(inner);
    const first = await executor.execute(invocation('docs/a.md'));
    expect(String(first.structured?.[SCOPED_RULES_RESULT_FIELD])).toContain('Docs rule');
    const second = await executor.execute(invocation('docs/b.md'));
    expect(second).toEqual({ structured: { ok: true } });
  });

  it('leaves a result with nothing structured alone', async () => {
    source();
    const runtime = scopedRulesRuntime('hello', () => workspace);
    runtime.preamble();
    const inner: RuntimeToolExecutorPort = {
      execute: () => Promise.resolve({ modelText: 'plain' }),
    };
    expect(await runtime.executor(inner).execute(invocation('docs/a.md'))).toEqual({
      modelText: 'plain',
    });
  });

  it('keeps a result that the rules would make too large', async () => {
    source();
    const runtime = scopedRulesRuntime('hello', () => workspace);
    runtime.preamble();
    const big = Object.fromEntries(
      Array.from({ length: MAX_RUNTIME_JSON_ENTRIES }, (_, i) => [`k${String(i)}`, i]),
    );
    const inner: RuntimeToolExecutorPort = { execute: () => Promise.resolve({ structured: big }) };
    const output = await runtime.executor(inner).execute(invocation('docs/a.md'));
    expect(output.structured).toEqual(big);
    expect(output.structured).not.toHaveProperty(SCOPED_RULES_RESULT_FIELD);
  });
});
