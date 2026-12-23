import { REPOSITORY_SKILL_PREFIX } from '../core/repository-skill.constants';
import { parseSkillFile } from '../core/skill-definition';

import type { SkillDefinition } from '../core/skill-definition.types';
import type { SkillFile, SkillSourcePort } from './skill-catalog.types';

function parsed(files: readonly SkillFile[]): SkillDefinition[] {
  return files.flatMap((file) => parseSkillFile(file.fileName, file.content) ?? []);
}

/** `repo-<name>`, or `repo-<name>-2` and so on when the repository uses that name itself. */
function repositoryName(name: string, taken: ReadonlySet<string>): string {
  const base = `${REPOSITORY_SKILL_PREFIX}${name}`;
  let candidate = base;
  for (let copy = 2; taken.has(candidate); copy += 1) candidate = `${base}-${String(copy)}`;
  return candidate;
}

/**
 * The skills a workspace offers as commands.
 *
 * Project skills win over global ones of the same name. A repository that
 * ships a `review` skill means its own review, and a profile-wide default that
 * quietly overrode it would be the opposite of what either author intended.
 *
 * A file that does not parse is skipped rather than reported: these are
 * workspace content, a half-written one is normal, and failing the catalog
 * over it would take every other skill down with it.
 */
export class SkillCatalogService {
  /**
   * `builtins` are the commands the extension ships, such as
   * `/security-review`, and `reserved` the names of its panel commands.
   *
   * The user's own profile may replace one: they wrote or installed that skill.
   * A repository may not, because opening a folder is not agreeing to a new
   * meaning for a command the user already knows. Its skill stays available
   * and visible under `repo-<name>`.
   */
  constructor(
    private readonly sources: SkillSourcePort,
    private readonly builtins: readonly SkillDefinition[] = [],
    private readonly reserved: readonly string[] = [],
  ) {}

  async list(): Promise<SkillDefinition[]> {
    const byName = new Map<string, SkillDefinition>(
      this.builtins.map((skill) => [skill.name, skill]),
    );
    for (const skill of parsed(await this.sources.global())) byName.set(skill.name, skill);
    const project = parsed(await this.sources.project());
    const taken = new Set([...byName.keys(), ...project.map(({ name }) => name)]);
    const kept = new Set([...this.builtins.map(({ name }) => name), ...this.reserved]);
    for (const skill of project) {
      const name = kept.has(skill.name) ? repositoryName(skill.name, taken) : skill.name;
      byName.set(name, { ...skill, name });
    }
    return [...byName.values()].sort((left, right) => left.name.localeCompare(right.name));
  }

  async find(name: string): Promise<SkillDefinition | undefined> {
    return (await this.list()).find((skill) => skill.name === name);
  }
}
