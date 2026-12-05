import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createProjectMemoryStore, projectMemoryFileFor } from '../../src/sdk/project-memory-store';
import {
  PROJECT_MEMORY_MAX_BYTES,
  PROJECT_MEMORY_MAX_COUNT,
} from '../../src/sdk/project-memory.constants';

const created: string[] = [];

afterEach(() => {
  for (const directory of created.splice(0)) rmSync(directory, { force: true, recursive: true });
});

function directory(prefix: string): string {
  const made = mkdtempSync(path.join(tmpdir(), prefix));
  created.push(made);
  return made;
}

function storeFor(state: string | undefined, workspace: string, zeroRetention = () => false) {
  return createProjectMemoryStore({ workspace, stateDirectory: state, zeroRetention });
}

describe('project memory store', () => {
  it('adds, replaces, removes and clears, with ids that are never reused', () => {
    const store = storeFor(undefined, directory('ws-'));

    const first = store.add('one');
    const second = store.add('two');
    store.remove(first.id);
    const third = store.add('three');
    store.replace(second.id, 'two again');

    expect(store.list().map((note) => [note.id, note.text])).toEqual([
      [2, 'two again'],
      [3, 'three'],
    ]);
    expect(third.id).toBe(3);
    store.clear();
    expect(store.list()).toEqual([]);
    expect(store.add('four').id).toBe(4);
  });

  it('refuses to replace or remove a note that is not there', () => {
    const store = storeFor(undefined, directory('ws-'));

    expect(() => store.replace(9, 'x')).toThrow(/no note 9/u);
    expect(() => {
      store.remove(9);
    }).toThrow(/no note 9/u);
  });

  it('holds at most 50 notes', () => {
    const store = storeFor(undefined, directory('ws-'));
    for (let index = 0; index < PROJECT_MEMORY_MAX_COUNT; index += 1) {
      store.add('n');
    }

    expect(() => store.add('one too many')).toThrow(/At most 50 notes/u);
    expect(store.list()).toHaveLength(PROJECT_MEMORY_MAX_COUNT);
  });

  it('holds at most 16 KB and keeps what it had when a note does not fit', () => {
    const store = storeFor(undefined, directory('ws-'));
    const big = 'x'.repeat(400);
    let added = 0;
    while (added < 50) {
      try {
        store.add(big);
        added += 1;
      } catch (error) {
        expect((error as Error).message).toMatch(/Project memory is full/u);
        break;
      }
    }

    expect(added).toBeGreaterThan(5);
    expect(added).toBeLessThan(50);
    expect(JSON.stringify(store.list()).length).toBeLessThanOrEqual(PROJECT_MEMORY_MAX_BYTES);
    expect(store.list()).toHaveLength(added);
  });

  it('persists to the state directory and a new store reads it back', () => {
    const state = directory('state-');
    const workspace = directory('ws-');
    storeFor(state, workspace).add('remember me');

    const again = storeFor(state, workspace);

    expect(again.list().map((note) => note.text)).toEqual(['remember me']);
    const file = projectMemoryFileFor(state, workspace);
    expect(existsSync(file)).toBe(true);
    expect(readdirSync(path.dirname(file)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('treats a corrupt file as no notes and recovers on the next write', () => {
    const state = directory('state-');
    const workspace = directory('ws-');
    storeFor(state, workspace).add('old');
    const file = projectMemoryFileFor(state, workspace);
    writeFileSync(file, '{not json');

    const fresh = storeFor(state, workspace);

    expect(fresh.list()).toEqual([]);
    fresh.add('new');
    expect(JSON.parse(readFileSync(file, 'utf8')).notes).toHaveLength(1);
  });

  it('treats a file of the wrong shape as no notes', () => {
    const state = directory('state-');
    const workspace = directory('ws-');
    storeFor(state, workspace).add('x');
    writeFileSync(projectMemoryFileFor(state, workspace), '{"notes":[{"id":"a"}]}');

    expect(storeFor(state, workspace).list()).toEqual([]);
  });

  it('keeps each workspace apart', () => {
    const state = directory('state-');
    const workspaceA = directory('ws-a-');
    const workspaceB = directory('ws-b-');
    storeFor(state, workspaceA).add('for a');

    expect(storeFor(state, workspaceB).list()).toEqual([]);
    expect(
      storeFor(state, workspaceA)
        .list()
        .map((note) => note.text),
    ).toEqual(['for a']);
  });

  it('never writes inside the workspace, even when the state directory is there', () => {
    const workspace = directory('ws-');
    const store = storeFor(path.join(workspace, '.state'), workspace);

    store.add('still remembered in memory');

    expect(store.list()).toHaveLength(1);
    expect(existsSync(path.join(workspace, '.state'))).toBe(false);
    expect(readdirSync(workspace)).toEqual([]);
  });

  it('never saves a new or edited note while zero data retention is on', () => {
    let zeroRetention = false;
    const store = storeFor(undefined, directory('ws-'), () => zeroRetention);
    const note = store.add('kept before retention changed');

    zeroRetention = true;

    expect(() => store.add('must not be saved')).toThrow(/zero data retention/u);
    expect(() => store.replace(note.id, 'must not be saved either')).toThrow(
      /zero data retention/u,
    );
    expect(store.list().map((entry) => entry.text)).toEqual(['kept before retention changed']);
    // Removing and listing what was already saved is unaffected.
    expect(() => {
      store.remove(note.id);
    }).not.toThrow();
    expect(store.list()).toEqual([]);
  });
});
