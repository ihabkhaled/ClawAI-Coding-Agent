import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PROJECT_MEMORY_MAX_COUNT } from '../../src/sdk/project-memory.constants';
import { ProjectMemoryNotes } from '../../src/services/project-memory-notes';
import { fakeOpenAiKey } from '../helpers/fake-secrets';

let base = '';
let root = '';
let state = '';

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'clawai-project-notes-'));
  root = path.join(base, 'workspace');
  state = path.join(base, 'state');
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe('ProjectMemoryNotes', () => {
  it('saves, changes and deletes a note, visible to another window', () => {
    const notes = new ProjectMemoryNotes(state, () => false);
    const other = new ProjectMemoryNotes(state, () => false);

    expect(notes.save(root, ' Use pnpm. ')).toEqual({ saved: true });
    const id = other.list(root)[0]?.id ?? 0;
    expect(other.list(root).map((note) => note.text)).toEqual(['Use pnpm.']);
    expect(other.save(root, 'Use npm.', id)).toEqual({ saved: true });
    expect(notes.list(root).map((note) => note.text)).toEqual(['Use npm.']);
    expect(notes.remove(root, id)).toBe(true);
    expect(other.list(root)).toEqual([]);
  });

  it('keeps the notes of two folders apart', () => {
    const notes = new ProjectMemoryNotes(state, () => false);
    notes.save(root, 'Use pnpm.');
    expect(notes.list(path.join(base, 'elsewhere'))).toEqual([]);
  });

  it('refuses secrets, empty text and changes to a note that is gone', () => {
    const notes = new ProjectMemoryNotes(state, () => false);
    expect(notes.save(root, `key ${fakeOpenAiKey()}`)).toEqual({
      saved: false,
      reason: 'secret-shaped',
    });
    expect(notes.save(root, '  ')).toEqual({ saved: false, reason: 'empty' });
    expect(notes.save(root, 'Use npm.', 7)).toEqual({ saved: false, reason: 'missing' });
    expect(notes.list(root)).toEqual([]);
  });

  it('refuses to save under zero data retention, but still deletes', () => {
    new ProjectMemoryNotes(state, () => false).save(root, 'Use pnpm.');
    const notes = new ProjectMemoryNotes(state, () => true);
    const id = notes.list(root)[0]?.id ?? 0;

    expect(notes.save(root, 'Another.')).toEqual({ saved: false, reason: 'zero-retention' });
    expect(notes.save(root, 'Changed.', id)).toEqual({ saved: false, reason: 'zero-retention' });
    expect(notes.list(root).map((note) => note.text)).toEqual(['Use pnpm.']);
    expect(notes.remove(root, id)).toBe(true);
  });

  it('says so when the notes are full', () => {
    const notes = new ProjectMemoryNotes(state, () => false);
    for (let index = 0; index < PROJECT_MEMORY_MAX_COUNT; index += 1) {
      notes.save(root, `Note ${String(index)}`);
    }
    expect(notes.save(root, 'One more.')).toEqual({ saved: false, reason: 'full' });
  });

  it('never reports a note as saved when the disk refused it', () => {
    writeFileSync(state, 'a file where the folder should be');
    const notes = new ProjectMemoryNotes(state, () => false);
    expect(notes.save(root, 'Use pnpm.')).toEqual({ saved: false, reason: 'not-written' });
  });
});
