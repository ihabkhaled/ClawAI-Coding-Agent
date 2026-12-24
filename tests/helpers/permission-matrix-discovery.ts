import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TOOL_PERMISSION_ROWS } from '../../src/sdk/tool-permission-table.constants';

export interface DiscoveredOperation {
  readonly tool: string;
  readonly operation: string;
}

const DEFINITION_START = /export const \w*(?:Tool)?Definition\w*: ToolDefinition = \{/gu;
const NAME = /\bname:\s*(?:'([^']+)'|([A-Z][A-Z0-9_]+))\s*,/u;
const OPERATIONS = /\boperations:\s*\[([^\]]*)\]/u;

/** The first match of `declaration` in any file under `src`. */
function declaredIn(root: string, declaration: RegExp): RegExpExecArray | undefined {
  const stack = [join(root, 'src')];
  for (let directory = stack.pop(); directory !== undefined; directory = stack.pop()) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.name.endsWith('.ts')) {
        const found = declaration.exec(readFileSync(path, 'utf8'));
        if (found !== null) return found;
      }
    }
  }
  return undefined;
}

/** The string a `const NAME = '...'` declaration under `src` gives an identifier. */
function constantValue(root: string, identifier: string): string {
  const declaration = new RegExp(String.raw`\bconst ${identifier}\s*=\s*'([^']+)'`, 'u');
  const value = declaredIn(root, declaration)?.slice(1, 2)[0];
  if (value === undefined) throw new Error(`Cannot resolve the tool name constant ${identifier}`);
  return value;
}

/** The keys of a `const NAME = { key: ..., 'other-key': ... }` table under `src`. */
function tableKeys(root: string, identifier: string): string[] {
  const declaration = new RegExp(
    String.raw`\bconst ${identifier}\s*=\s*\{\r?\n([\s\S]*?)\r?\n\}`,
    'u',
  );
  const body = declaredIn(root, declaration)?.slice(1, 2)[0] ?? '';
  return [...body.matchAll(/^ {2}(?:'([^']+)'|([A-Za-z_]\w*)):/gmu)].flatMap((match) => {
    // Only one alternative of the pair participates in each match; the other is
    // undefined at runtime even though the array element type says `string`.
    const groups = match.slice(1, 3) as (string | undefined)[];
    return groups.filter((key): key is string => key !== undefined);
  });
}

/**
 * The operations a definition lists: quoted names, constants that hold a name, and
 * `...Object.keys(TABLE)` spreads. Anything else is not read, and the caller refuses it.
 */
function operationsOf(list: string, root: string): string[] {
  const items = list.matchAll(/\.\.\.Object\.keys\((\w+)\)|'([^']+)'|\b([A-Z][A-Z0-9_]+)\b/gu);
  return [...items].flatMap((match) => {
    const [, table, literal, constant] = match;
    if (table !== undefined) return tableKeys(root, table);
    if (literal !== undefined) return [literal];
    return constant === undefined ? [] : [constantValue(root, constant)];
  });
}

function definitionsIn(source: string, root: string): DiscoveredOperation[] {
  const found: DiscoveredOperation[] = [];
  for (const start of source.matchAll(DEFINITION_START)) {
    const body = source.slice(start.index + start[0].length);
    const name = NAME.exec(body);
    const operations = OPERATIONS.exec(body);
    if (name === null || operations === null) {
      throw new Error(`Cannot read the name or operations of ${start[0]}`);
    }
    const literal = name.slice(1, 2)[0];
    const identifier = name.slice(2, 3)[0];
    const tool = literal ?? constantValue(root, identifier ?? '');
    const listed = operationsOf(operations.slice(1, 2).join(''), root);
    // A definition read as empty would be missing from the matrix with nothing to say so.
    if (listed.length === 0) throw new Error(`Cannot read the operations of ${tool}`);
    for (const operation of listed) found.push({ tool, operation });
  }
  return found;
}

/**
 * The files whose tool definitions are scanned: every executor, the MCP definition,
 * and definitions that live in `src/core` beside the code they describe.
 */
export const EXTRA_DEFINITION_FILES: readonly string[] = [
  'src/core/mcp/mcp-tool-definition.ts',
  // `workspace.web` (search, fetch, crawl, extract) is defined with its operations, not in an executor.
  'src/core/web-research-operations.ts',
];

/** Absolute paths of every file `discoverToolOperations` reads a definition from. */
export function scannedDefinitionFiles(root: string): string[] {
  return [
    ...readdirSync(join(root, 'src/infrastructure'))
      .filter((name) => /-(?:tool-executor|fixture-executor)\.ts$/u.test(name))
      .map((name) => join(root, 'src/infrastructure', name)),
    ...EXTRA_DEFINITION_FILES.map((file) => join(root, file)),
  ];
}

/**
 * Every tool operation the runtime can be asked to run, read from the tool
 * definitions the executors export.
 *
 * Read from source rather than imported: the executors import `vscode`, which
 * a unit test cannot load. A definition this scan cannot read is a definition
 * the "every operation is classified" test cannot see, so the scan is itself
 * checked against a floor in the test.
 */
export function discoverToolOperations(root: string): readonly DiscoveredOperation[] {
  const files = scannedDefinitionFiles(root);
  const seen = new Map<string, DiscoveredOperation>();
  for (const file of files) {
    for (const item of definitionsIn(readFileSync(file, 'utf8'), root)) {
      seen.set(`${item.tool}.${item.operation}`, item);
    }
  }
  // The headless agent's tools are not executors; their operations come from the SDK permission table.
  for (const { tool, operation } of TOOL_PERMISSION_ROWS)
    seen.set(`${tool}.${operation}`, { tool, operation });
  return [...seen.values()].sort((a, b) =>
    `${a.tool}.${a.operation}`.localeCompare(`${b.tool}.${b.operation}`),
  );
}
