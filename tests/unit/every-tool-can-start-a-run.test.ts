import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { createRuntimeInvocationRegistry } from '../../src/core/runtime/runtime-invocation-registry';

import type { ToolDefinition } from '../../src/core/runtime/runtime-tool-contracts';

vi.mock('vscode', () => ({}));

const SOURCE = path.resolve(__dirname, '..', '..', 'src');
const DECLARATION = /export const (\w*ToolDefinition): ToolDefinition = \{/gu;

function declared(): { file: string; name: string }[] {
  return readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .flatMap((file) =>
      [...readFileSync(path.join(SOURCE, file), 'utf8').matchAll(DECLARATION)].map((match) => ({
        file,
        name: match[1] ?? '',
      })),
    );
}

const tools = declared();

// One tool the registry refuses stops every run that offers it, before the first step. The diagram tool did
// that in 1.148.0 and 1.149.0: its nested object did not say what it allows.
describe('every declared tool can be offered to a run', () => {
  it('finds the declared tools', () => {
    expect(tools.length).toBeGreaterThan(40);
  });

  it.each(tools)('$name', async ({ file, name }) => {
    const module = (await import(path.join(SOURCE, file))) as Record<string, ToolDefinition>;
    const definition = module[name];
    expect(definition).toBeDefined();
    if (definition === undefined) return;
    expect(() =>
      createRuntimeInvocationRegistry({
        runId: 'run-tools-0001',
        turnId: 'turn-tools-0001',
        epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
        definitions: [definition],
      }),
    ).not.toThrow();
  });
});
