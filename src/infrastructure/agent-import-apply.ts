import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import {
  CLAWAI_DIRECTORY,
  IMPORT_MAX_MCP_BYTES,
  IMPORT_MCP_FILE,
  IMPORT_RENAME_SUFFIX,
} from '../core/agent-import/agent-import.constants';

import { ensureDirectory, readPlainFile, realDirectory } from './agent-import-files';
import { replaceFileAtomically } from './atomic-file';

import type {
  ImportCandidate,
  ImportClashChoice,
  ImportOutcome,
  ImportPlanItem,
  ImportReceipt,
  ImportWrite,
  UndoOutcome,
} from '../core/agent-import/agent-import.types';
import type { ImportApplyRoots, ImportRoots } from './agent-import-files';

type FileWrite = Extract<ImportWrite, { kind: 'file' }>;

const receiptSchema = z
  .object({
    version: z.literal(1),
    files: z
      .array(
        z
          .object({
            area: z.enum(['project', 'user']),
            directory: z.enum(['skills', 'agents']),
            fileName: z.string().regex(/^[a-z][a-z0-9-]{1,87}\.md$/u),
            sha256: z.string().regex(/^[0-9a-f]{64}$/u),
          })
          .strict(),
      )
      .max(500),
    mcp: z
      .array(
        z
          .object({
            name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/u),
            sha256: z.string().regex(/^[0-9a-f]{64}$/u),
            createdFile: z.boolean(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();

function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** The folder a file lands in, as path segments from its root; the user folder has none. */
function fileFolder(
  roots: ImportRoots,
  write: FileWrite,
): { root: string; segments: string[] } | undefined {
  if (write.area === 'project') {
    return { root: roots.projectRoot, segments: [CLAWAI_DIRECTORY, write.directory] };
  }
  if (roots.userSkillsDir === undefined || write.directory !== 'skills') return undefined;
  return { root: dirname(roots.userSkillsDir), segments: [basename(roots.userSkillsDir)] };
}

async function fileTaken(roots: ImportRoots, write: FileWrite): Promise<boolean> {
  const folder = fileFolder(roots, write);
  if (folder === undefined) return true;
  return exists(join(folder.root, ...folder.segments, write.fileName));
}

interface McpState {
  readonly document: Record<string, unknown> | undefined;
  readonly existed: boolean;
  readonly key: 'mcpServers' | 'servers';
  readonly names: ReadonlySet<string>;
}

async function readMcpState(roots: ImportRoots): Promise<McpState> {
  const path = join(roots.projectRoot, ...IMPORT_MCP_FILE.split('/'));
  const text = await readPlainFile(path, IMPORT_MAX_MCP_BYTES);
  if (text === undefined) {
    const present = await exists(path);
    return {
      document: present ? undefined : {},
      existed: present,
      key: 'mcpServers',
      names: new Set(),
    };
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    const document = parsed as Record<string, unknown>;
    const key = 'servers' in document && !('mcpServers' in document) ? 'servers' : 'mcpServers';
    const names = new Set(
      ['mcpServers', 'servers'].flatMap((field) => {
        const block = document[field];
        return typeof block === 'object' && block !== null ? Object.keys(block) : [];
      }),
    );
    return { document, existed: true, key, names };
  } catch {
    return { document: undefined, existed: true, key: 'mcpServers', names: new Set() };
  }
}

/** Marks each candidate that would land on something that is already there. */
export async function planImport(
  candidates: readonly ImportCandidate[],
  roots: ImportRoots,
): Promise<readonly ImportPlanItem[]> {
  const mcp = await readMcpState(roots);
  const plan: ImportPlanItem[] = [];
  for (const candidate of candidates) {
    const { write } = candidate;
    const clash = write.kind === 'mcp' ? mcp.names.has(write.name) : await fileTaken(roots, write);
    plan.push({ candidate, clash });
  }
  return plan;
}

function renamed(candidate: ImportCandidate): ImportCandidate | undefined {
  const name = `${candidate.name}${IMPORT_RENAME_SUFFIX}`;
  const { write } = candidate;
  if (name.length > 63) return undefined;
  if (write.kind === 'mcp') return { ...candidate, name, write: { ...write, name } };
  const content = write.content.replace(`\nname: ${candidate.name}\n`, `\nname: ${name}\n`);
  return { ...candidate, name, write: { ...write, fileName: `${name}.md`, content } };
}

async function writeNew(path: string, content: string): Promise<boolean> {
  try {
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

/** Replaces a file whole through a temporary file beside it, so a crash never leaves half a file. */
async function replaceFile(path: string, content: string): Promise<void> {
  const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  // Retries the rename: Windows refuses it while another process holds the target for an instant.
  await replaceFileAtomically(temporary, path, content);
}

/**
 * Where the receipt of one project is kept: in a folder only this machine
 * writes, named by the project, never inside the repository. A receipt that
 * came with a cloned repository is not read at all.
 */
function receiptPath(roots: ImportApplyRoots): string {
  const key = hash(resolve(roots.projectRoot)).slice(0, 24);
  return join(roots.receiptDir, `import-receipt-${key}.json`);
}

async function readReceipt(roots: ImportApplyRoots): Promise<ImportReceipt> {
  const text = await readPlainFile(receiptPath(roots), IMPORT_MAX_MCP_BYTES);
  try {
    const parsed = receiptSchema.safeParse(JSON.parse(text ?? 'null'));
    if (parsed.success) return parsed.data;
  } catch {
    // An unreadable receipt is the same as none: nothing earlier can be undone.
  }
  return { version: 1, files: [], mcp: [] };
}

async function saveReceipt(roots: ImportApplyRoots, receipt: ImportReceipt): Promise<void> {
  await mkdir(roots.receiptDir, { recursive: true });
  await replaceFile(receiptPath(roots), `${JSON.stringify(receipt, null, 2)}\n`);
}

async function writeFileItem(
  roots: ImportRoots,
  write: FileWrite,
  receipt: { files: ImportReceipt['files'][number][] },
): Promise<boolean> {
  const folder = fileFolder(roots, write);
  if (folder === undefined) return false;
  if (write.area === 'user') await mkdir(folder.root, { recursive: true }).catch(() => undefined);
  const directory = await ensureDirectory(folder.root, folder.segments);
  if (
    directory === undefined ||
    !(await writeNew(join(directory, write.fileName), write.content))
  ) {
    return false;
  }
  receipt.files.push({
    area: write.area,
    directory: write.directory,
    fileName: write.fileName,
    sha256: hash(write.content),
  });
  return true;
}

/** What to write for an item: as it is, renamed when its name is taken and that was chosen, or nothing. */
function chosenWrite(
  item: ImportPlanItem,
  clashChoice: ImportClashChoice,
): ImportWrite | undefined {
  if (!item.clash) return item.candidate.write;
  return clashChoice === 'rename' ? renamed(item.candidate)?.write : undefined;
}

interface McpBatch {
  readonly servers: Record<string, unknown>;
  readonly added: ImportReceipt['mcp'][number][];
}

type McpWrite = Extract<ImportWrite, { kind: 'mcp' }>;

/** Queues one server for the file, unless its name is taken or the file cannot be extended. */
function queueServer(mcp: McpState, batch: McpBatch, write: McpWrite): boolean {
  if (mcp.document === undefined || mcp.names.has(write.name) || write.name in batch.servers) {
    return false;
  }
  batch.servers[write.name] = write.entry;
  batch.added.push({
    name: write.name,
    sha256: hash(JSON.stringify(write.entry)),
    createdFile: !mcp.existed,
  });
  return true;
}

/** Writes the queued servers into `.clawai/mcp.json`; false when the folder is not a plain folder. */
async function flushServers(roots: ImportRoots, mcp: McpState, batch: McpBatch): Promise<boolean> {
  if (batch.added.length === 0 || mcp.document === undefined) return true;
  const folder = await ensureDirectory(roots.projectRoot, [CLAWAI_DIRECTORY]);
  if (folder === undefined) return false;
  const block = mcp.document[mcp.key];
  const merged = {
    ...mcp.document,
    [mcp.key]: { ...(typeof block === 'object' && block !== null ? block : {}), ...batch.servers },
  };
  await replaceFile(join(folder, 'mcp.json'), `${JSON.stringify(merged, null, 2)}\n`);
  return true;
}

/**
 * Writes the chosen items. Nothing is overwritten: an item whose name is taken
 * is renamed or skipped, as chosen. A receipt of exactly what was written is
 * kept beside it, so `undoImport` takes back that and nothing else.
 */
export async function applyImport(
  chosen: readonly ImportPlanItem[],
  clashChoice: ImportClashChoice,
  roots: ImportApplyRoots,
): Promise<ImportOutcome> {
  const earlier = await readReceipt(roots);
  const files = [...earlier.files];
  const mcp = await readMcpState(roots);
  const batch: McpBatch = { servers: {}, added: [] };
  let written = 0;
  let skipped = 0;
  let servers: ImportReceipt['mcp'][number][] = [];
  try {
    for (const item of chosen) {
      const write = chosenWrite(item, clashChoice);
      let done = false;
      if (write?.kind === 'mcp') done = queueServer(mcp, batch, write);
      else if (write?.kind === 'file') done = await writeFileItem(roots, write, { files });
      if (done) written += 1;
      else skipped += 1;
    }
    if (!(await flushServers(roots, mcp, batch))) {
      skipped += batch.added.length;
      written -= batch.added.length;
      batch.added.length = 0;
    }
    servers = batch.added;
  } finally {
    // Whatever was written before a failure is on the receipt, so Undo can take it back.
    await saveReceipt(roots, { version: 1, files, mcp: [...earlier.mcp, ...servers] });
  }
  return { written, skipped };
}

async function undoFiles(roots: ImportApplyRoots, receipt: ImportReceipt): Promise<UndoOutcome> {
  let removed = 0;
  let kept = 0;
  for (const item of receipt.files) {
    const folder = fileFolder(roots, { kind: 'file', ...item, content: '' });
    if (folder === undefined) {
      kept += 1;
      continue;
    }
    if ((await realDirectory(folder.root, folder.segments)) === undefined) {
      kept += 1;
      continue;
    }
    const path = join(folder.root, ...folder.segments, item.fileName);
    const text = await readPlainFile(path, IMPORT_MAX_MCP_BYTES);
    if (text === undefined) continue;
    if (hash(text) === item.sha256) {
      await unlink(path);
      removed += 1;
    } else {
      kept += 1;
    }
  }
  return { removed, kept };
}

/** The servers of one block without the ones this import added and nobody changed. */
function takeBack(
  block: Record<string, unknown>,
  receipt: ImportReceipt,
): { left: Record<string, unknown>; removed: number; kept: number } {
  const ours = new Map(receipt.mcp.map((item) => [item.name, item.sha256]));
  let removed = 0;
  let kept = 0;
  const left = Object.fromEntries(
    Object.entries(block).filter(([name, entry]) => {
      const expected = ours.get(name);
      if (expected === undefined) return true;
      if (hash(JSON.stringify(entry)) !== expected) {
        kept += 1;
        return true;
      }
      removed += 1;
      return false;
    }),
  );
  return { left, removed, kept };
}

async function undoMcp(roots: ImportRoots, receipt: ImportReceipt): Promise<UndoOutcome> {
  if (receipt.mcp.length === 0) return { removed: 0, kept: 0 };
  const state = await readMcpState(roots);
  if (state.document === undefined) return { removed: 0, kept: receipt.mcp.length };
  const document = { ...state.document };
  let removed = 0;
  let kept = 0;
  for (const field of ['mcpServers', 'servers'] as const) {
    const block = document[field];
    if (typeof block !== 'object' || block === null) continue;
    const taken = takeBack(block as Record<string, unknown>, receipt);
    document[field] = taken.left;
    removed += taken.removed;
    kept += taken.kept;
  }
  const empty = ['mcpServers', 'servers'].every((field) => {
    const block = document[field];
    return typeof block !== 'object' || block === null || Object.keys(block).length === 0;
  });
  const path = join(roots.projectRoot, ...IMPORT_MCP_FILE.split('/'));
  // Only a file that holds nothing but the server lists goes; any other key is the user's.
  const onlyServerLists = Object.keys(document).every(
    (field) => field === 'mcpServers' || field === 'servers',
  );
  if (empty && receipt.mcp.some((item) => item.createdFile) && onlyServerLists) {
    await unlink(path);
  } else if (removed > 0) {
    await replaceFile(path, `${JSON.stringify(document, null, 2)}\n`);
  }
  return { removed, kept };
}

/** Takes back what the receipt lists. A file or server changed since is left as it is. */
export async function undoImport(roots: ImportApplyRoots): Promise<UndoOutcome> {
  const receipt = await readReceipt(roots);
  if (receipt.files.length === 0 && receipt.mcp.length === 0) return { removed: 0, kept: 0 };
  const files = await undoFiles(roots, receipt);
  const mcp = await undoMcp(roots, receipt);
  await unlink(receiptPath(roots)).catch(() => undefined);
  return { removed: files.removed + mcp.removed, kept: files.kept + mcp.kept };
}
