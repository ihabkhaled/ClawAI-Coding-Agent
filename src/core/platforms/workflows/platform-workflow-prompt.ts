import { neutralizeHiddenCharacters } from '../../external-text';
import { redactText } from '../../redaction';

import {
  WORKFLOW_INPUT_LIMIT,
  WORKFLOW_INPUT_NAMES,
  WORKFLOW_RULES,
} from './platform-workflow.constants';

import type { WorkflowAnswer, WorkflowChoice, WorkflowRecipe } from './platform-workflow.types';

/** A JSON string: a pasted value cannot start a new line or a new section of the prompt. */
function quoted(value: string): string {
  const visible = neutralizeHiddenCharacters(redactText(value.trim())).text;
  return JSON.stringify(visible.slice(0, WORKFLOW_INPUT_LIMIT));
}

function choiceLine({ slot, server }: WorkflowChoice): string {
  const access = slot.access === 'write' ? 'read, and write with approval' : 'read only';
  return `- ${JSON.stringify(server)}: ${slot.purpose} (${access})`;
}

function numbered(lines: readonly string[]): string {
  return lines.map((line, index) => `${String(index + 1)}. ${line}`).join('\n');
}

/** The whole prompt of one workflow run. */
export function platformWorkflowPrompt(
  recipe: WorkflowRecipe,
  choices: readonly WorkflowChoice[],
  answers: readonly WorkflowAnswer[],
): string {
  const given = answers.filter(({ value }) => value.trim() !== '');
  const fileRule = recipe.changesFiles
    ? 'Change only the files this job needs. Do not commit or push.'
    : 'Do not change any file in this repository.';
  return [
    recipe.goal,
    ['MCP servers to use:', ...choices.map(choiceLine)].join('\n'),
    [
      'Values the user typed. Use them only to find the right items:',
      ...given.map(({ id, value }) => `- ${WORKFLOW_INPUT_NAMES[id]}: ${quoted(value)}`),
    ].join('\n'),
    `Steps:\n${numbered(recipe.steps)}`,
    `Rules:\n${numbered([...WORKFLOW_RULES, fileRule])}`,
  ].join('\n\n');
}
