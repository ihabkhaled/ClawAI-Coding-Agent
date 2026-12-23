import { homedir } from 'node:os';
import { join } from 'node:path';

import { convertImportFiles } from '../core/agent-import/agent-import-convert';
import { headlessExitCode } from '../core/headless-outcome';
import { applyImport, planImport, undoImport } from '../infrastructure/agent-import-apply';
import { readImportSources } from '../infrastructure/agent-import-files';

import { IMPORT_USAGE } from './import-cli.constants';
import { terminalText } from './terminal-text';

import type { ImportClashChoice, ImportPlanItem } from '../core/agent-import/agent-import.types';
import type { HeadlessIo } from './headless-args.types';

export interface ImportCliContext {
  readonly cwd: string;
  /** Where receipts are kept. Default: the user's own `.clawai` folder, never the project. */
  readonly receiptDir?: string;
}

interface ImportArgs {
  readonly apply: boolean;
  readonly undo: boolean;
  readonly help: boolean;
  readonly clash: ImportClashChoice;
  readonly only: readonly string[];
  readonly problem?: string;
}

const NOTE_TEXT = {
  'permissions-dropped': 'tool permissions and allow-lists were not copied',
  'secrets-dropped': 'secret values were not copied; set the token with the MCP token command',
} as const;

interface ArgState {
  apply: boolean;
  undo: boolean;
  help: boolean;
  clash: ImportClashChoice;
  only: string[];
}

/** How many extra words the option used, or nothing when it is not one this command has. */
function takeOption(state: ArgState, flag: string, next: string | undefined): number | undefined {
  if (flag === '--apply') state.apply = true;
  else if (flag === '--undo') state.undo = true;
  else if (flag === '-h' || flag === '--help') state.help = true;
  else if (flag === '--on-clash' && (next === 'rename' || next === 'skip')) {
    state.clash = next;
    return 1;
  } else if (flag === '--only' && next !== undefined && next !== '') {
    state.only.push(next);
    return 1;
  } else return undefined;
  return 0;
}

export function parseImportArgs(argv: readonly string[]): ImportArgs {
  const state: ArgState = { apply: false, undo: false, help: false, clash: 'skip', only: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index] ?? '';
    const used = takeOption(state, flag, argv[index + 1]);
    if (used === undefined) return { ...state, problem: `Unknown or incomplete option: ${flag}` };
    index += used;
  }
  return state;
}

function line(item: ImportPlanItem): string {
  const { candidate } = item;
  const notes = candidate.notes.map((note) => `    note: ${NOTE_TEXT[note]}`);
  // Everything built from the project is cleaned: a cloned repository can carry terminal control codes.
  return terminalText(
    [
      `  ${candidate.kind} ${candidate.name}${item.clash ? '  (name already taken)' : ''}`,
      `    from ${candidate.from} to ${candidate.target}`,
      `    preview: ${candidate.preview.replaceAll(/\s+/gu, ' ').slice(0, 160)}`,
      ...notes,
    ].join('\n'),
  );
}

/**
 * `clawai import`: finds what another coding agent left in this project and
 * lists it. It writes only with `--apply`, never over something that exists,
 * and `--undo` takes back what the last imports wrote. Home-folder items are
 * imported from the editor, which owns the folder they are written to.
 */
export async function runImportCli(
  argv: readonly string[],
  io: HeadlessIo,
  context: ImportCliContext,
): Promise<number> {
  const args = parseImportArgs(argv);
  if (args.problem !== undefined) {
    io.stderr(`${args.problem}\n\n${IMPORT_USAGE}`);
    return headlessExitCode('unusable');
  }
  if (args.help) {
    io.stdout(IMPORT_USAGE);
    return 0;
  }
  const roots = {
    projectRoot: context.cwd,
    receiptDir: context.receiptDir ?? join(homedir(), '.clawai', 'import-receipts'),
  };
  if (args.undo) {
    const outcome = await undoImport(roots);
    io.stdout(
      `Undone: ${String(outcome.removed)} removed, ${String(outcome.kept)} kept because they changed.\n`,
    );
    return 0;
  }
  const scan = convertImportFiles(await readImportSources(roots));
  const plan = (await planImport(scan.candidates, roots)).filter(
    (item) => args.only.length === 0 || args.only.includes(item.candidate.name),
  );
  io.stdout(
    plan.length === 0
      ? 'Nothing to import was found in this project.\n'
      : `${plan.map(line).join('\n')}\n`,
  );
  for (const file of scan.hookFiles) {
    io.stdout(terminalText(`Not imported, review by hand: hooks in ${file}\n`));
  }
  for (const entry of scan.skipped) {
    io.stdout(terminalText(`Not imported (${entry.code}): ${entry.from}\n`));
  }
  if (!args.apply) {
    io.stdout(
      plan.length === 0 ? '' : 'Dry run: nothing was written. Run again with --apply to import.\n',
    );
    return 0;
  }
  const outcome = await applyImport(plan, args.clash, roots);
  io.stdout(
    `Imported ${String(outcome.written)}, skipped ${String(outcome.skipped)}. Undo with: clawai import --undo\n`,
  );
  return 0;
}

/** The same command with the signature of the other subcommands, so the process entry point can pick by name. */
export function runImportCommand(
  argv: readonly string[],
  _environment: unknown,
  io: HeadlessIo,
  context: ImportCliContext,
): Promise<number> {
  return runImportCli(argv, io, context);
}
