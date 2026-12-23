import { describe, expect, it } from 'vitest';

import { SkillCatalogService } from '../../src/services/skill-catalog-service';

import type { SkillFile } from '../../src/services/skill-catalog.types';

function catalog(global: SkillFile[] = [], project: SkillFile[] = []): SkillCatalogService {
  return new SkillCatalogService({
    global: async () => global,
    project: async () => project,
  });
}

describe('SkillCatalogService', () => {
  it('offers nothing when there are no skill files', async () => {
    expect(await catalog().list()).toEqual([]);
  });

  it('reads a project skill', async () => {
    const skills = await catalog([], [{ fileName: 'review.md', content: 'Review it.' }]).list();

    expect(skills.map(({ name }) => name)).toEqual(['review']);
  });

  it('lets a project skill win over a profile-wide one of the same name', async () => {
    const skills = await catalog(
      [{ fileName: 'review.md', content: 'Global review.' }],
      [{ fileName: 'review.md', content: 'Project review.' }],
    ).list();

    expect(skills).toHaveLength(1);
    expect(skills[0]?.body).toBe('Project review.');
  });

  it('keeps a global skill the project does not override', async () => {
    const skills = await catalog(
      [{ fileName: 'audit.md', content: 'Audit it.' }],
      [{ fileName: 'review.md', content: 'Review it.' }],
    ).list();

    expect(skills.map(({ name }) => name)).toEqual(['audit', 'review']);
  });

  it('skips a file that does not parse rather than failing the catalog', async () => {
    const skills = await catalog(
      [],
      [
        { fileName: 'review.md', content: 'Review it.' },
        { fileName: 'half-written.md', content: '   ' },
      ],
    ).list();

    expect(skills.map(({ name }) => name)).toEqual(['review']);
  });

  it('sorts by name so the list does not reshuffle between reads', async () => {
    const skills = await catalog(
      [],
      [
        { fileName: 'zebra.md', content: 'Z.' },
        { fileName: 'alpha.md', content: 'A.' },
      ],
    ).list();

    expect(skills.map(({ name }) => name)).toEqual(['alpha', 'zebra']);
  });

  it('finds one skill by name', async () => {
    const found = await catalog([], [{ fileName: 'review.md', content: 'Review it.' }]).find(
      'review',
    );

    expect(found?.body).toBe('Review it.');
  });

  describe('with built-in commands', () => {
    const builtIn = { name: 'verify', description: 'Built in', body: 'Ours.' };
    const withBuiltIns = (global: SkillFile[], project: SkillFile[]) =>
      new SkillCatalogService(
        { global: async () => global, project: async () => project },
        [builtIn],
        ['review'],
      );

    it('keeps the built-in and offers the repository skill under another name', async () => {
      const subject = withBuiltIns([], [{ fileName: 'verify.md', content: 'Theirs.' }]);

      expect((await subject.find('verify'))?.body).toBe('Ours.');
      expect((await subject.find('repo-verify'))?.body).toBe('Theirs.');
    });

    it('keeps a panel command name free of repository skills', async () => {
      const subject = withBuiltIns([], [{ fileName: 'review.md', content: 'Theirs.' }]);

      expect(await subject.find('review')).toBeUndefined();
      expect((await subject.find('repo-review'))?.body).toBe('Theirs.');
    });

    it('loses neither skill when the repository already uses the other name', async () => {
      const subject = withBuiltIns(
        [],
        [
          { fileName: 'verify.md', content: 'One.' },
          { fileName: 'repo-verify.md', content: 'Two.' },
        ],
      );

      expect((await subject.find('repo-verify'))?.body).toBe('Two.');
      expect((await subject.find('repo-verify-2'))?.body).toBe('One.');
    });

    it('lets the user replace a built-in from their own profile, and no repository undo that', async () => {
      const subject = withBuiltIns(
        [{ fileName: 'verify.md', content: 'Mine.' }],
        [{ fileName: 'verify.md', content: 'Theirs.' }],
      );

      expect((await subject.find('verify'))?.body).toBe('Mine.');
      expect((await subject.find('repo-verify'))?.body).toBe('Theirs.');
    });
  });

  it('finds nothing for a name nobody defined', async () => {
    expect(await catalog().find('missing')).toBeUndefined();
  });
});
