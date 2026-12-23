import { BUILT_IN_SKILLS } from '../core/built-in-skills.constants';
import { INTERVIEW_COMMAND } from '../core/interview-command.constants';
import { PANEL_COMMAND_NAMES } from '../core/panel-commands.constants';
import { renderSkillPrompt } from '../core/skill-definition';
import { parseSlashInvocation } from '../core/slash-command';

/**
 * The task behind `-p "/verify the login page"`.
 *
 * Only the commands shipped with the agent are known here. The command line
 * reads no skill files, so a repository cannot give one a different meaning.
 * Anything else that starts with a slash is sent as it was typed. A command that
 * cannot work without the panel is refused before a request is made.
 */
export function expandHeadlessPrompt(prompt: string): string {
  const invocation = parseSlashInvocation(prompt.trim());
  if (invocation === undefined) return prompt;
  const { name, argumentText } = invocation;
  if (name === INTERVIEW_COMMAND) {
    throw new Error(
      '/interview needs a person to answer its questions. Use it in the editor panel.',
    );
  }
  const skill = BUILT_IN_SKILLS.find((candidate) => candidate.name === name);
  if (skill !== undefined) return renderSkillPrompt(skill, argumentText);
  if (argumentText.length === 0 && PANEL_COMMAND_NAMES.includes(name)) {
    throw new Error(`/${name} works in the editor panel only.`);
  }
  return prompt;
}
