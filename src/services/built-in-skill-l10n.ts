import * as vscode from 'vscode';

import { BUILT_IN_SKILLS } from '../core/built-in-skills.constants';

import type { SkillDefinition } from '../core/skill-definition.types';

/**
 * The built-in skills with their descriptions in the editor's language.
 *
 * The definitions live in `core`, which does not import `vscode`, so the
 * translation happens here at the edge. Each description is a literal inside
 * `vscode.l10n.t` because the locale generator finds messages by scanning for
 * that call; a key built at run time would never be translated. Only the
 * description is localised: the name is the slash command a user types, and
 * the body is the instruction the model follows.
 */
export function localizedBuiltInSkills(
  skills: readonly SkillDefinition[] = BUILT_IN_SKILLS,
): readonly SkillDefinition[] {
  const descriptions: Readonly<Record<string, string>> = {
    'security-review': vscode.l10n.t(
      'Review the pending change for security issues and scan dependencies',
    ),
    verify: vscode.l10n.t('Check that the current change really works, without editing it'),
    simplify: vscode.l10n.t('Make the changed code simpler without changing what it does'),
    'explain-changes': vscode.l10n.t(
      'Explain the current change in plain words, without editing it',
    ),
    init: vscode.l10n.t('Write a short guide to this project that agents read first'),
    interview: vscode.l10n.t(
      'Answer a few questions first, then agree on the request before any edit',
    ),
    'fix-tests': vscode.l10n.t('Find out why tests fail and fix the real cause'),
    'write-tests': vscode.l10n.t('Write tests for the changed code or a file you name'),
    document: vscode.l10n.t('Update the documentation to match the code'),
    debug: vscode.l10n.t('Find the cause of a problem with evidence before fixing it'),
    'release-notes': vscode.l10n.t('Write release notes from the commits since the last release'),
  };
  return skills.map((skill) => ({
    ...skill,
    description: descriptions[skill.name] ?? skill.description,
  }));
}
