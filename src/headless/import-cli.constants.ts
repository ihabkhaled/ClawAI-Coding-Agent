import { COPYRIGHT_CLI_LINE } from '../core/copyright.constants';

export const IMPORT_COMMAND = 'import';

export const IMPORT_USAGE = [
  'Usage: clawai import [--apply] [--only <name>] [--on-clash rename|skip] | clawai import --undo',
  '',
  'Finds what Claude Code or Gemini CLI left in this project (skills, slash commands, sub-agents, MCP servers) and lists it.',
  'It is a dry run unless --apply is given. Nothing that exists is overwritten.',
  'Never imported: tokens, keys, Authorization headers, secret-looking environment values, permissions, auto-approve',
  'settings. Hooks are listed as "review by hand". MCP servers land in .clawai/mcp.json and ask like any workspace server.',
  '',
  'Options:',
  '  --apply               Write the listed items (default: only list them).',
  '  --only <name>         Import just this name. Repeatable.',
  '  --on-clash <choice>   rename: keep both, the new one gets "-imported"; skip (default): leave the existing one.',
  '  --undo                Remove what earlier imports wrote, if it has not changed since.',
  '',
  'Exit: 0 done, 2 unusable arguments.',
  '',
  COPYRIGHT_CLI_LINE,
  '',
].join('\n');
