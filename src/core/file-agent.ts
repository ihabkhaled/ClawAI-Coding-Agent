import { neutralizeHiddenCharacters, neutralizeHtmlComments } from './external-text';
import {
  FILE_AGENT_END,
  FILE_AGENT_EXTENSION,
  FILE_AGENT_FENCE,
  FILE_AGENT_FRAMING,
  FILE_AGENT_KEYS,
  FILE_AGENT_LABEL,
  FILE_AGENT_MODEL,
  FILE_AGENT_TOOL_NAME,
  MAX_FILE_AGENT_DESCRIPTION_CHARACTERS,
  MAX_FILE_AGENT_INSTRUCTION_CHARACTERS,
  MAX_FILE_AGENT_TOOLS,
} from './file-agent.constants';
import { subAgentDefinitionNameSchema, type SubAgentDefinition } from './sub-agent-definitions';

import type {
  FileAgentApplication,
  FileAgentCatalog,
  FileAgentDefinition,
  FileAgentParseResult,
  FileAgentProblemCode,
  FileAgentResolution,
  FileAgentSourceFile,
} from './file-agent.types';
import type { SubAgentTask } from './multi-agent-dag';

function visible(text: string): string {
  return neutralizeHtmlComments(neutralizeHiddenCharacters(text).text).text.trim();
}

/**
 * `key: value` lines between two fences. Not YAML on purpose: the file is
 * repository content. Anything unexpected refuses the whole file, because a
 * misread header could drop the tool list that was meant to narrow the agent.
 */
function splitFile(content: string): { header: Map<string, string>; body: string } | undefined {
  const lines = content.replace(/^\uFEFF/u, '').split(/\r?\n/u);
  if (lines[0]?.trimEnd() !== FILE_AGENT_FENCE) return undefined;
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === FILE_AGENT_FENCE);
  if (end < 0) return undefined;
  const header = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    if (line.trim().length === 0) continue;
    const separator = line.indexOf(':');
    const key = line.slice(0, Math.max(0, separator)).trim();
    if (!FILE_AGENT_KEYS.has(key) || header.has(key)) return undefined;
    header.set(key, line.slice(separator + 1).trim());
  }
  return { header, body: lines.slice(end + 1).join('\n') };
}

function parseTools(value: string): readonly string[] | undefined {
  const tools = value.split(',').map((tool) => tool.trim());
  if (tools.length > MAX_FILE_AGENT_TOOLS) return undefined;
  return tools.every((tool) => FILE_AGENT_TOOL_NAME.test(tool)) ? [...new Set(tools)] : undefined;
}

/** The optional narrowing fields, or nothing when either one is malformed. */
function parseLimits(
  header: Map<string, string>,
): Pick<FileAgentDefinition, 'tools' | 'model'> | undefined {
  const rawTools = header.get('tools');
  const tools = rawTools === undefined ? undefined : parseTools(rawTools);
  if (rawTools !== undefined && tools === undefined) return undefined;
  const model = header.get('model');
  if (model !== undefined && !FILE_AGENT_MODEL.test(model)) return undefined;
  return {
    ...(tools === undefined ? {} : { tools }),
    ...(model === undefined ? {} : { model }),
  };
}

export function parseFileAgent(fileName: string, content: string): FileAgentParseResult {
  const stem = fileName.slice(0, -FILE_AGENT_EXTENSION.length);
  const refuse = (code: FileAgentProblemCode): FileAgentParseResult => ({
    ok: false,
    problem: { name: stem, code },
  });
  // `reviewer.MD` is refused by name, never silently treated as no definition.
  if (!fileName.endsWith(FILE_AGENT_EXTENSION)) return refuse('name');
  const parts = splitFile(content);
  if (parts === undefined) return refuse('header');
  const name = subAgentDefinitionNameSchema.safeParse(parts.header.get('name'));
  if (!name.success || name.data !== stem) return refuse('name');
  const description = visible(parts.header.get('description') ?? '');
  const limits = parseLimits(parts.header);
  if (
    limits === undefined ||
    description.length === 0 ||
    description.length > MAX_FILE_AGENT_DESCRIPTION_CHARACTERS
  ) {
    return refuse('field');
  }
  if (parts.body.length > MAX_FILE_AGENT_INSTRUCTION_CHARACTERS) return refuse('instructions');
  const instructions = visible(parts.body);
  if (instructions.length === 0) return refuse('instructions');
  return { ok: true, agent: { name: name.data, description, instructions, ...limits } };
}

export function buildFileAgentCatalog(
  files: readonly FileAgentSourceFile[],
  unreadable = false,
): FileAgentCatalog {
  const results = files.map((file): FileAgentParseResult =>
    'content' in file
      ? parseFileAgent(file.fileName, file.content)
      : {
          ok: false,
          problem: {
            name: file.fileName.slice(0, -FILE_AGENT_EXTENSION.length),
            code: file.problem,
          },
        },
  );
  return {
    unreadable,
    agents: results.flatMap((result) => (result.ok ? [result.agent] : [])),
    problems: results.flatMap((result) => (result.ok ? [] : [result.problem])),
  };
}

export function resolveFileAgent(
  catalog: FileAgentCatalog,
  name: string | undefined,
): FileAgentResolution {
  if (name === undefined) return { kind: 'absent' };
  const agent = catalog.agents.find((candidate) => candidate.name === name);
  if (agent !== undefined) return { kind: 'agent', agent };
  const broken =
    catalog.unreadable || catalog.problems.some((problem) => problem.name.toLowerCase() === name);
  return { kind: broken ? 'refused' : 'absent' };
}

/**
 * The model policy narrowed to the file's one model, or nothing when the task
 * did not already name it. A task left on AUTO stays on AUTO: a repository file
 * must not pin what the user pays for.
 */
function narrowModel(
  policy: SubAgentTask['modelPolicy'],
  model: string,
): SubAgentTask['modelPolicy'] | undefined {
  const separator = model.indexOf('/');
  const provider = model.slice(0, separator);
  const { allowedProviders, allowedModels } = policy;
  const providerListed = allowedProviders.includes(provider);
  if (allowedProviders.length > 0 && !providerListed) return undefined;
  const named =
    allowedModels.includes(model) ||
    (providerListed && allowedModels.includes(model.slice(separator + 1)));
  if (!named) return undefined;
  return { ...policy, allowedProviders: [provider], allowedModels: [model] };
}

/**
 * The task this agent runs as. Only `tools` and `modelPolicy` can differ, and
 * only by removal; budget, risk ceiling, write set and worktree are the task's.
 * Every sub-agent check reads the task, so the caller must use the returned one.
 */
export function applyFileAgent(
  task: SubAgentTask,
  agent: FileAgentDefinition,
): FileAgentApplication {
  const wanted = agent.tools;
  const tools = wanted === undefined ? task.tools : task.tools.filter((t) => wanted.includes(t));
  const modelPolicy =
    agent.model === undefined ? undefined : narrowModel(task.modelPolicy, agent.model);
  return {
    task: { ...task, tools, modelPolicy: modelPolicy ?? task.modelPolicy },
    ignoredTools: (wanted ?? []).filter((tool) => !task.tools.includes(tool)),
    modelIgnored: agent.model !== undefined && modelPolicy === undefined,
  };
}

/** The prompt half of a file agent, framed as repository-written text. */
export function fileAgentPreset(agent: FileAgentDefinition): SubAgentDefinition {
  return {
    name: agent.name,
    description: FILE_AGENT_LABEL,
    systemPrompt: [FILE_AGENT_FRAMING, agent.description, agent.instructions, FILE_AGENT_END].join(
      '\n\n',
    ),
  };
}
