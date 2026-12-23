import path from 'node:path';

import * as vscode from 'vscode';
import { z } from 'zod';

import { findFailureLocations } from '../core/failure-location';
import { FAILURE_OUTPUT_TAIL_CHARS } from '../core/failure-location.constants';
import { toTerminalSafeText } from '../core/terminal-output';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import type { FailureLocation } from '../core/failure-location.types';
import type {
  FixWithClawAiDiagnosticInput,
  FixWithClawAiFailedTestInput,
} from '../core/fix-with-clawai.types';
import type { FailureOutput, RelativePathOf } from './fix-with-clawai-inputs.types';

const position = z.number().int().min(1).max(10_000_000);

const diagnosticSchema = z.object({
  kind: z.literal('diagnostic'),
  path: z.string().min(1).max(4_096),
  line: position,
  column: position,
  endLine: position.optional(),
  endColumn: position.optional(),
  source: z.string().max(200).optional(),
  code: z.string().max(200).optional(),
  message: z.string().max(200_000),
});

const uriSchema = z.custom<vscode.Uri>((value) => value instanceof vscode.Uri);
const rangeSchema = z.object({ start: z.object({ line: z.number().int().min(0) }) });

/** What VS Code passes to a command of the `testing/message/context` menu. */
const testFailureSchema = z.object({
  test: z
    .object({ label: z.string(), uri: uriSchema.optional(), range: rangeSchema.optional() })
    .optional(),
  message: z.object({
    message: z.union([z.string(), z.object({ value: z.string() })]),
    expectedOutput: z.string().optional(),
    actualOutput: z.string().optional(),
    location: z.object({ uri: uriSchema, range: rangeSchema.optional() }).optional(),
  }),
});

type TestFailure = z.output<typeof testFailureSchema>;

/** The quick fix's argument, checked again: any extension may run a command with any value. */
export function diagnosticInputFrom(value: unknown): FixWithClawAiDiagnosticInput | undefined {
  const parsed = diagnosticSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { code, endColumn, endLine, source, ...required } = parsed.data;
  return {
    ...required,
    ...(endLine === undefined ? {} : { endLine }),
    ...(endColumn === undefined ? {} : { endColumn }),
    ...(source === undefined ? {} : { source }),
    ...(code === undefined ? {} : { code }),
  };
}

function failureText(message: TestFailure['message']): string {
  const text = typeof message.message === 'string' ? message.message : message.message.value;
  return [
    text,
    ...(message.expectedOutput === undefined ? [] : [`Expected: ${message.expectedOutput}`]),
    ...(message.actualOutput === undefined ? [] : [`Actual: ${message.actualOutput}`]),
  ].join('\n');
}

/**
 * A failure from the Testing view. The place the assertion failed is preferred
 * over the place the test is declared, but only when it is in this workspace:
 * an assertion that throws inside a library still belongs to the test.
 */
export function failedTestInputFrom(
  value: unknown,
  relativePath: RelativePathOf,
): FixWithClawAiFailedTestInput | undefined {
  const parsed = testFailureSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { message, test } = parsed.data;
  for (const place of [message.location, test]) {
    const file = place?.uri === undefined ? undefined : relativePath(place.uri);
    if (file === undefined || !isSafeRelativeWorkspacePath(file)) continue;
    const line = place?.range?.start.line;
    return {
      kind: 'failed-test',
      path: file,
      testName: test?.label ?? file,
      message: failureText(message),
      ...(line === undefined ? {} : { line: line + 1 }),
    };
  }
  return undefined;
}

/** The location as a file that exists inside the selected folder, or nothing. */
async function workspaceFile(
  location: FailureLocation,
  roots: readonly vscode.Uri[],
  relativePath: RelativePathOf,
): Promise<string | undefined> {
  const candidates = path.isAbsolute(location.path)
    ? [vscode.Uri.file(location.path)]
    : roots.map((root) => vscode.Uri.joinPath(root, location.path.replaceAll('\\', '/')));
  for (const uri of candidates) {
    // Ownership first: a network path in the output must never be contacted.
    const file = relativePath(uri);
    if (file === undefined || !isSafeRelativeWorkspacePath(file)) continue;
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      if ((stat.type & vscode.FileType.File) !== 0) return file;
    } catch {
      // Not a file here: the next root, or the next name in the output, may be.
    }
  }
  return undefined;
}

/** A failure read out of printed output: the first file it names that is in this workspace. */
export async function failedOutputInputFrom(
  output: FailureOutput,
  relativePath: RelativePathOf,
): Promise<FixWithClawAiFailedTestInput | undefined> {
  const text = toTerminalSafeText(output.text).text.trim();
  for (const location of findFailureLocations(text)) {
    const file = await workspaceFile(location, output.roots, relativePath);
    if (file === undefined) continue;
    return {
      kind: 'failed-test',
      path: file,
      testName: output.label,
      message: text.slice(-FAILURE_OUTPUT_TAIL_CHARS),
      ...(location.line === undefined ? {} : { line: location.line }),
    };
  }
  return undefined;
}
