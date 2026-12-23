import { describe, expect, it } from 'vitest';

import {
  PrivateFileError,
  PrivateListError,
  ignoreFileLines,
  privateList,
} from '../../src/core/private-files';
import { createPrivateGuard, privatePathSegments } from '../../src/core/private-files-guard';

import type { PrivateList, PrivateListSource } from '../../src/core/private-files.types';

function ignore(name: string, base: string, ...lines: string[]): PrivateList {
  return privateList(name, base, lines, 'ignore-file');
}

function sourceOf(lists: Record<string, PrivateList[]>): PrivateListSource {
  return { listsIn: (directory) => lists[directory] ?? [] };
}

describe('private file guard', () => {
  const top = ignore('.clawai/ignore', '', 'private/', '*.pem', '!public.pem');
  const guard = createPrivateGuard(sourceOf({ '': [top] }));

  it('names the list that keeps a file private', () => {
    expect(guard.exclusionOf('private/notes.txt')).toBe('.clawai/ignore');
    expect(guard.exclusionOf('keys/server.pem')).toBe('.clawai/ignore');
    expect(guard.exclusionOf('src/index.ts')).toBeUndefined();
  });

  it('lets a later rule of the same list take a file back', () => {
    expect(guard.exclusionOf('keys/public.pem')).toBeUndefined();
  });

  it('keeps a file in a private folder private whatever a later rule says', () => {
    const list = ignore('.clawai/ignore', '', 'private/', '!private/open.txt');
    const folder = createPrivateGuard(sourceOf({ '': [list] }));
    expect(folder.exclusionOf('private/open.txt')).toBe('.clawai/ignore');
  });

  it('tests a folder as a folder', () => {
    expect(guard.exclusionOf('private', true)).toBe('.clawai/ignore');
    expect(guard.exclusionOf('private', false)).toBeUndefined();
  });

  it.each([
    ['dot dot', 'src/../private/notes.txt'],
    ['dot', './private/./notes.txt'],
    ['backslash', 'private\\notes.txt'],
    ['letter case', 'PRIVATE/Notes.txt'],
    ['trailing dot', 'private./notes.txt'],
    ['trailing space', 'private /notes.txt'],
    ['data stream', 'private/notes.txt::$DATA'],
    ['double slash', 'private//notes.txt'],
    ['leading slash', '/private/notes.txt'],
  ])('is not got around by %s', (_label, path) => {
    expect(guard.exclusionOf(path)).toBe('.clawai/ignore');
  });

  it('does not decide for a path that climbs out of the top', () => {
    expect(privatePathSegments('../private/x')).toBeUndefined();
    expect(guard.exclusionOf('../private/x')).toBeUndefined();
  });

  it('uses a list of a folder only below that folder', () => {
    const nested = ignore('packages/a/.aiexclude', 'packages/a', 'secret.txt');
    const scoped = createPrivateGuard(sourceOf({ 'packages/a': [nested] }));
    expect(scoped.exclusionOf('packages/a/secret.txt')).toBe('packages/a/.aiexclude');
    expect(scoped.exclusionOf('packages/a/deep/secret.txt')).toBe('packages/a/.aiexclude');
    expect(scoped.exclusionOf('packages/b/secret.txt')).toBeUndefined();
    expect(scoped.exclusionOf('secret.txt')).toBeUndefined();
  });

  it('reads the setting from the top and names it', () => {
    const setting = privateList(
      'the clawAI.exclude setting',
      '',
      ['**/*.p12', '**/node_modules/**'],
      'setting',
    );
    const withSetting = createPrivateGuard(sourceOf({}), setting);
    expect(withSetting.exclusionOf('a/b/key.p12')).toBe('the clawAI.exclude setting');
    expect(withSetting.exclusionOf('a/node_modules/x.js')).toBeUndefined();
  });

  it('refuses with a message that names the list and never the content', () => {
    expect(() => {
      guard.assertAllowed('private/notes.txt');
    }).toThrow(PrivateFileError);
    expect(() => {
      guard.assertAllowed('private/notes.txt');
    }).toThrow(/private\/notes\.txt: this file is excluded by \.clawai\/ignore/u);
    expect(() => {
      guard.assertAllowed('src/index.ts');
    }).not.toThrow();
  });

  it('lets a failing list source refuse the question', () => {
    const broken = createPrivateGuard({
      listsIn: () => {
        throw new PrivateListError('.cursorignore', 'it cannot be read');
      },
    });
    expect(() => broken.exclusionOf('src/index.ts')).toThrow(PrivateListError);
  });

  it('reads an ignore file saved as UTF-16 and refuses a binary one', () => {
    const text = '\uFEFFprivate/\r\n';
    const bytes = new Uint8Array(text.length * 2);
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      bytes[index * 2] = code & 0xff;
      bytes[index * 2 + 1] = code >> 8;
    }
    expect(ignoreFileLines('.cursorignore', bytes).join('\n')).toContain('private/');
    expect(() => ignoreFileLines('.cursorignore', new Uint8Array([0x61, 0, 0x62, 0xff]))).toThrow(
      PrivateListError,
    );
  });
});
