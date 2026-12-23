import { describe, expect, it } from 'vitest';

import { BUILT_IN_SKILLS } from '../../src/core/built-in-skills.constants';
import { PANEL_COMMAND_NAMES } from '../../src/core/panel-commands.constants';
import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { resolveHeadlessInputs } from '../../src/headless/headless-inputs';
import { expandHeadlessPrompt } from '../../src/headless/headless-slash-commands';

describe('expandHeadlessPrompt', () => {
  it('sends the text of a built-in command with what was typed after it', () => {
    const prompt = expandHeadlessPrompt('/verify the login page');
    expect(prompt).toContain('Do not edit any file');
    expect(prompt).toContain('the login page');
    expect(prompt).not.toContain('$ARGUMENTS');
  });

  it.each(['fix src/a.ts', '/unknown thing', '/etc/hosts is wrong', '/review src/a.ts'])(
    'sends %j as typed',
    (prompt) => {
      expect(expandHeadlessPrompt(prompt)).toBe(prompt);
    },
  );

  it('refuses /interview, as nobody can answer', () => {
    expect(() => expandHeadlessPrompt('/interview a page')).toThrow('needs a person');
  });

  it.each(PANEL_COMMAND_NAMES)('refuses the panel command /%s', (name) => {
    expect(() => expandHeadlessPrompt(`/${name}`)).toThrow('editor panel only');
  });

  it('reports a refused command as an unusable input, before any request', async () => {
    const parsed = parseHeadlessArgs(['-p', '/compact'], {}, process.cwd());
    if (parsed.kind !== 'run') throw new Error('did not parse');
    await expect(resolveHeadlessInputs(parsed.invocation, process.cwd())).resolves.toMatchObject({
      ok: false,
    });
  });
});

describe('the shipped commands', () => {
  it('use each name once, and never for both a task and a panel command', () => {
    const names = [...BUILT_IN_SKILLS.map(({ name }) => name), ...PANEL_COMMAND_NAMES];
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(BUILT_IN_SKILLS.map((skill) => [skill.name, skill] as const))(
    '/%s passes on what the user typed',
    (_name, skill) => {
      expect(skill.body).toContain('$ARGUMENTS');
    },
  );
});
