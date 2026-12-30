import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

interface Option {
  value: string;
  hidden: boolean;
  disabled: boolean;
}

const chat = readFileSync('media/chat.js', 'utf8');

/** Runs the real context rule from `media/chat.js` against a stand-in select. */
function contextRule() {
  const source = /^let chatContext[\s\S]*?^function syncContextOptions\([\s\S]*?^\}/mu.exec(
    chat,
  )?.[0];
  if (source === undefined) throw new Error('syncContextOptions not found in chat.js');
  const options: Option[] = ['smart', 'file', 'selection', 'workspace', 'none'].map((value) => ({
    value,
    hidden: false,
    disabled: false,
  }));
  const elements = { runMode: { value: 'agent' }, contextMode: { value: 'smart', options } };
  const currentState = { workspaceReadiness: { hasSelection: false } };
  const sync = runInNewContext(`${source}\nsyncContextOptions;`, {
    elements,
    currentState,
  }) as () => void;
  return { elements, currentState, options, sync };
}

const enabled = (options: Option[]): string[] =>
  options.filter((option) => !option.disabled).map((option) => option.value);

describe('the context list', () => {
  it('offers in Agent mode only what changes a run', () => {
    const rule = contextRule();
    rule.sync();
    expect(enabled(rule.options)).toEqual(['smart', 'file']);
    rule.currentState.workspaceReadiness.hasSelection = true;
    rule.sync();
    expect(enabled(rule.options)).toEqual(['smart', 'file', 'selection']);
  });

  it('gives Chat its own choice back after a visit to Agent mode', () => {
    const rule = contextRule();
    rule.elements.contextMode.value = 'none';
    rule.sync();
    expect(rule.elements.contextMode.value).toBe('smart');
    rule.elements.runMode.value = 'chat';
    rule.sync();
    expect(rule.elements.contextMode.value).toBe('none');
    expect(rule.options.every((option) => !option.hidden)).toBe(true);
  });
});

describe('compare and bookmarks controls', () => {
  it('hides the model picker in compare modes and searches the ticked list', () => {
    expect(chat).toContain("elements.modelSelect.closest('.model-control').hidden");
    expect(chat).toContain("elements.modelSearch.addEventListener('input', filterCompareModels)");
  });

  it('closes the bookmarks list from its button and from a press outside', () => {
    const script = readFileSync('media/extras/chat-navigation.js', 'utf8');
    expect(script).toContain("byId('chatNavBookmarksClose').addEventListener('click'");
    expect(script).toContain("document.addEventListener('pointerdown'");
  });
});
