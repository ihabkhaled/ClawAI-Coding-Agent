import { skillNameSchema } from '../skill-definition';
import { subAgentDefinitionNameSchema } from '../sub-agent-definitions';

import { convertMcpFile } from './agent-import-mcp';
import { firstLine, plainValue, readTomlStrings, splitMarkdown } from './agent-import-text';
import {
  CLAUDE_AGENTS_DIRECTORY,
  CLAUDE_COMMANDS_DIRECTORY,
  CLAUDE_MCP_FILE,
  CLAUDE_SETTINGS_FILES,
  CLAUDE_SKILLS_DIRECTORY,
  CLAWAI_DIRECTORY,
  GEMINI_COMMANDS_DIRECTORY,
  IMPORT_MAX_AGENT_BODY_CHARACTERS,
  IMPORT_MAX_DESCRIPTION_CHARACTERS,
  IMPORT_MCP_FILE,
  IMPORT_PREVIEW_CHARACTERS,
  SHELL_INJECTION_PATTERN,
} from './agent-import.constants';

import type {
  ImportCandidate,
  ImportConversion,
  ImportKind,
  ImportNoteCode,
  ImportSkipCode,
  ImportSkipped,
  ImportSourceFile,
  ImportSourceId,
} from './agent-import.types';

/** A name in the way this extension spells one: lower case, hyphens, no surprises. */
export function importName(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');
}

/** The header keys that are a permission or an allow-list in the other agent. */
const PERMISSION_KEYS = [
  'allowed-tools',
  'disallowed-tools',
  'tools',
  'disallowedtools',
  'permissionmode',
  'model',
];
const HOOK_KEYS = ['hooks'];
const AGENT_ONLY_KEYS = ['mcpservers'];

function skillText(
  name: string,
  description: string,
  hint: string | undefined,
  body: string,
): string {
  const lines = ['---', `name: ${name}`, `description: ${description}`];
  if (hint !== undefined && hint !== '') lines.push(`argument-hint: ${hint}`);
  return `${lines.join('\n')}\n---\n\n${body}\n`;
}

interface Built {
  readonly candidate?: ImportCandidate;
  readonly skip?: ImportSkipCode;
  readonly hooks?: boolean;
}

function fileCandidate(
  source: ImportSourceId,
  kind: ImportKind,
  file: ImportSourceFile,
  name: string,
  directory: 'skills' | 'agents',
  content: string,
  notes: readonly ImportNoteCode[],
): ImportCandidate {
  const fileName = `${name}.md`;
  return {
    id: `${source}:${kind}:${file.scope}:${name}`,
    source,
    kind,
    scope: file.scope,
    name,
    from: file.path,
    target:
      file.scope === 'project'
        ? `${CLAWAI_DIRECTORY}/${directory}/${fileName}`
        : `${directory}/${fileName}`,
    preview: content.slice(0, IMPORT_PREVIEW_CHARACTERS),
    notes,
    write: { kind: 'file', area: file.scope, directory, fileName, content },
  };
}

function headerNotes(header: ReadonlyMap<string, string>): readonly ImportNoteCode[] {
  return PERMISSION_KEYS.some((key) => header.has(key)) ? ['permissions-dropped'] : [];
}

/** A Claude Code skill or slash command: Markdown with an optional header. */
function markdownPrompt(kind: 'skill' | 'command', file: ImportSourceFile, rawName: string): Built {
  const { header, body } = splitMarkdown(file.content);
  const name = importName(plainValue(header.get('name')) ?? rawName);
  if (!skillNameSchema.safeParse(name).success || body === '') return { skip: 'invalid' };
  if (SHELL_INJECTION_PATTERN.test(body)) return { skip: 'runs-shell' };
  const description = (plainValue(header.get('description')) ?? firstLine(body, 160)).slice(
    0,
    IMPORT_MAX_DESCRIPTION_CHARACTERS,
  );
  const hint = plainValue(header.get('argument-hint'));
  const content = skillText(name, description === '' ? name : description, hint, body);
  return {
    candidate: fileCandidate(
      'claude-code',
      kind,
      file,
      name,
      'skills',
      content,
      headerNotes(header),
    ),
    hooks: HOOK_KEYS.some((key) => header.has(key)),
  };
}

/** A Claude Code sub-agent: name, description and the instructions. Its tools and model are not carried over. */
function subAgent(file: ImportSourceFile, rawName: string): Built {
  const { header, body } = splitMarkdown(file.content);
  const name = importName(plainValue(header.get('name')) ?? rawName);
  const description = plainValue(header.get('description'));
  if (
    !subAgentDefinitionNameSchema.safeParse(name).success ||
    description === undefined ||
    body === '' ||
    body.length > IMPORT_MAX_AGENT_BODY_CHARACTERS
  ) {
    return { skip: 'invalid' };
  }
  const content = `---\nname: ${name}\ndescription: ${description.slice(0, IMPORT_MAX_DESCRIPTION_CHARACTERS)}\n---\n${body}\n`;
  const notes = [...PERMISSION_KEYS, ...AGENT_ONLY_KEYS].some((key) => header.has(key))
    ? (['permissions-dropped'] as const)
    : [];
  return {
    candidate: fileCandidate('claude-code', 'sub-agent', file, name, 'agents', content, notes),
    hooks: HOOK_KEYS.some((key) => header.has(key)),
  };
}

/** A Gemini CLI command: a TOML file with `prompt` and `description`. */
function geminiCommand(file: ImportSourceFile, rawName: string): Built {
  const fields = readTomlStrings(file.content);
  const prompt = fields.get('prompt')?.trim() ?? '';
  const name = importName(rawName);
  if (!skillNameSchema.safeParse(name).success || prompt === '') return { skip: 'invalid' };
  if (SHELL_INJECTION_PATTERN.test(prompt)) return { skip: 'runs-shell' };
  const body = prompt.replaceAll('{{args}}', () => '$ARGUMENTS');
  const description = plainValue(fields.get('description')) ?? firstLine(body, 160);
  const content = skillText(name, description === '' ? name : description, undefined, body);
  return { candidate: fileCandidate('gemini-cli', 'command', file, name, 'skills', content, []) };
}

function segments(path: string): readonly string[] {
  return path.split('/');
}

function route(file: ImportSourceFile): Built | undefined {
  const parts = segments(file.path);
  const leaf = parts.at(-1) ?? '';
  const parent = parts.slice(0, -1).join('/');
  if (
    parts.length === 4 &&
    parent.startsWith(`${CLAUDE_SKILLS_DIRECTORY}/`) &&
    leaf === 'SKILL.md'
  ) {
    return markdownPrompt('skill', file, parts[2] ?? '');
  }
  return routeCommand(file, parent, leaf);
}

function routeCommand(file: ImportSourceFile, parent: string, leaf: string): Built | undefined {
  if (parent === CLAUDE_COMMANDS_DIRECTORY && leaf.endsWith('.md')) {
    return markdownPrompt('command', file, leaf.slice(0, -3));
  }
  if (parent === CLAUDE_AGENTS_DIRECTORY && leaf.endsWith('.md') && file.scope === 'project') {
    return subAgent(file, leaf.slice(0, -3));
  }
  if (parent === GEMINI_COMMANDS_DIRECTORY && leaf.endsWith('.toml')) {
    return geminiCommand(file, leaf.slice(0, -5));
  }
  return undefined;
}

/** Whether a settings file declares hooks. The hooks themselves are never read further. */
function declaresHooks(content: string): boolean {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return false;
    const hooks = (parsed as Record<string, unknown>).hooks;
    return typeof hooks === 'object' && hooks !== null && Object.keys(hooks).length > 0;
  } catch {
    return false;
  }
}

/**
 * What can be brought over from the files another agent left, as candidates.
 * Pure: it reads nothing and writes nothing. A file it does not know is ignored.
 * Secret values never reach a candidate, and neither do permissions or hooks.
 */
export function convertImportFiles(files: readonly ImportSourceFile[]): ImportConversion {
  const candidates: ImportCandidate[] = [];
  const skipped: ImportSkipped[] = [];
  const hookFiles = new Set<string>();
  const seen = new Set<string>();
  for (const file of files) {
    if (file.scope === 'project' && file.path === CLAUDE_MCP_FILE) {
      const mcp = convertMcpFile(file, IMPORT_MCP_FILE);
      candidates.push(...mcp.candidates);
      skipped.push(...mcp.skipped);
      continue;
    }
    if (file.scope === 'project' && CLAUDE_SETTINGS_FILES.includes(file.path)) {
      if (declaresHooks(file.content)) hookFiles.add(file.path);
      continue;
    }
    const built = route(file);
    if (built === undefined) continue;
    if (built.hooks === true) hookFiles.add(file.path);
    if (built.candidate === undefined) {
      skipped.push({ from: file.path, code: built.skip ?? 'invalid' });
    } else if (!seen.has(`${built.candidate.scope}:${built.candidate.target}`)) {
      seen.add(`${built.candidate.scope}:${built.candidate.target}`);
      candidates.push(built.candidate);
    }
  }
  return { candidates, skipped, hookFiles: [...hookFiles] };
}
