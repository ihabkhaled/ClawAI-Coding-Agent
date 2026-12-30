import { describe, expect, it } from 'vitest';

import {
  BACKEND_CLOUD_URL,
  BACKEND_LOCAL_URL,
  FRONTEND_CLOUD_URL,
} from '../../src/core/configuration';
import { renderChatMarkup } from '../../src/webview/chat-markup';

describe('renderChatMarkup', () => {
  const html = renderChatMarkup({
    cspSource: 'vscode-webview://test',
    language: 'en',
    logoUri: 'vscode-webview://test/icon.png',
    nonce: 'test-nonce',
    scriptUri: 'vscode-webview://test/chat.js',
    styleUri: 'vscode-webview://test/chat.css',
    translate: (message) => message,
  });

  it('claims neither signed out nor the sign-in screen before the first state', () => {
    expect(html).toMatch(/id="connectionGate"[^>]*hidden/u);
    expect(html).toContain('<small id="backendLabel">Connecting</small>');
  });

  it('renders the Signal Desk run region, token meter, and progressive composer controls', () => {
    expect(html).toContain('id="workspaceBar"');
    expect(html).toContain('class="brand-logo"');
    expect(html).toContain('vscode-webview://test/icon.png');
    expect(html).toContain('id="conversationTokenMeter"');
    expect(html).toContain('id="languageButton"');
    expect(html).toContain('aria-label="Change display language"');
    expect(html).toContain('Current model');
    expect(html).toContain('Context used');
    expect(html).toContain('Agent behavior');
    expect(html).toContain('data-reasoning-steps="{0} steps · {1} tokens"');
    expect(html).toContain(
      'data-reasoning-private="ClawAI reports how much the model thought, never what it thought."',
    );
    expect(html).not.toContain('<dt>Plan</dt>');
    expect(html).toContain('id="runDeck"');
    expect(html).toContain('id="runDeckCount"');
    expect(html).toContain('id="activeRunList"');
    expect(html).toContain('id="waitingRunList"');
    expect(html).toContain('aria-label="Runs"');
    expect(html).toContain('id="conversation" class="conversation execution-spine"');
    expect(html).toContain('id="emptyState"');
    expect(html).toContain('<p>Type a task, or / for commands</p>');
    expect(html).not.toContain('data-prompt-kind');
    expect(html.indexOf('id="approvalApprove"')).toBeLessThan(html.indexOf('id="approvalReject"'));
    expect(html).toContain('id="modelSelect"');
    expect(html).toContain('<details id="moreSettings"');
    expect(html).toContain('id="moreSettingsSummary"');
    expect(html).not.toContain('id="agentMode"');
    expect(html).toContain('id="modeButton"');
    expect(html).toContain('id="effortMode"');
    expect(html).toContain('id="speedMode"');
    expect(html).toContain('id="permissionMode"');
    expect(html).toContain('id="contextMode"');
    expect(html).toContain('id="researchMode"');
    expect(html).toContain('id="externalOutputButton"');
    expect(html).toContain('value="NONE"');
    expect(html).toContain('id="selectedModelStrip"');
    expect(html).toContain('id="historySelect"');
    expect(html).toContain('id="conversationTitle"');
    expect(html).toContain('aria-label="Conversation history"');
    expect(html).toContain('id="connectionGate"');
    expect(html).toContain('id="backendUrlInput"');
    expect(html).toContain('name="backendEnvironment"');
    // One server choice at sign-in; the web app address is only an optional custom field.
    expect(html).not.toContain('name="frontendEnvironment"');
    expect(html).toContain('id="frontendUrlInput"');
    expect(html).toContain('id="backendEnvironmentCloud"');
    expect(html).toContain('id="connectionSettingsButton"');
    expect(html).toContain('id="connectButton"');
    expect(html).toContain('id="authenticatedUi"');
    expect(html).toContain('id="approvalReview"');
  });

  it('offers every cloud radio as a selectable lane labelled with its real origin', () => {
    for (const id of ['backendEnvironmentCloud', 'settingsBackendCloud', 'settingsFrontendCloud']) {
      const radio = new RegExp(`<input id="${id}"[^>]*>`, 'iu').exec(html)?.[0];
      expect(radio, `${id} is missing from the markup`).toBeDefined();
      expect(radio).toContain('value="CLOUD"');
      expect(radio).not.toContain('disabled');
    }
    expect(html).not.toContain('environment-disabled');
    expect(html).not.toContain('Coming soon');
  });

  it('prints resolver origins so the gate cannot drift from what it connects to', () => {
    expect(html).toContain(`<small>${BACKEND_CLOUD_URL}</small>`);
    expect(html).toContain(`<small>${FRONTEND_CLOUD_URL}</small>`);
    expect(html).toContain(`<small>${BACKEND_LOCAL_URL}</small>`);
    expect(html).toContain(`placeholder="${BACKEND_LOCAL_URL}"`);
  });

  it('keeps one composer row: add, run, model, effort and Send', () => {
    const rail = html.slice(html.indexOf('<div class="control-rail primary-control-rail">'));
    const row = rail.replace(/<details id="moreSettings"[\s\S]*?<\/details>/u, '<add>');
    expect(row).toMatch(/<add>[\s\S]*id="runMode"[\s\S]*id="modelSelect"[\s\S]*id="effortMode"/u);
    expect(row.indexOf('id="sendButton"')).toBeGreaterThan(row.indexOf('id="effortMode"'));
    expect(row).not.toContain('id="attachmentButton"');
    expect(html).not.toContain('composer-footnote');
  });

  it('keeps every other composer action one click away in the add menu', () => {
    const menu = /<div class="secondary-controls">([\s\S]*?)<\/details>/u.exec(html)?.[1];
    expect(menu, 'add menu is missing').toBeDefined();
    for (const id of [
      'attachmentButton',
      'browserAttachButton',
      'mentionButton',
      'moreOptions',
      'focusToggle',
      'menuTools',
      'speedMode',
      'contextMode',
      'researchMode',
    ]) {
      expect(menu).toContain(`id="${id}"`);
    }
    expect(menu).not.toContain('id="effortMode"');
  });

  it('keeps one permission mode selector beside Send, with Auto in place of Autonomous Scoped', () => {
    const rail = html.slice(html.indexOf('<div class="actions">'));
    expect(rail.indexOf('id="modeButton"')).toBeGreaterThan(-1);
    expect(rail.indexOf('id="modeButton"')).toBeLessThan(rail.indexOf('id="sendButton"'));
    expect(html).toContain('<option value="AUTONOMOUS_SCOPED">Auto</option>');
    expect(html).not.toContain('Autonomous Scoped');
    const modes = [...html.matchAll(/role="menuitemradio"[^>]*data-mode="([A-Z_]+)"/gu)].map(
      (match) => match[1],
    );
    expect(modes).toEqual([
      'ASK',
      'ENTERPRISE_LOCKED',
      'AUTO_EDIT',
      'PLAN',
      'AUTONOMOUS_SCOPED',
      'BYPASS_PERMISSIONS',
    ]);
    expect(html).toContain('Shift+Tab to switch');
  });

  it('puts dictation on the composer row and keeps the add menu short', () => {
    expect(html.indexOf('id="voiceButton"')).toBeGreaterThan(html.indexOf('id="researchMode"'));
    const menu = html.slice(
      html.indexOf('class="secondary-controls"'),
      html.indexOf('id="moreOptions"'),
    );
    const controls = [...menu.matchAll(/<(?:button|select) id="(\w+)"/gu)].map((match) => match[1]);
    expect(controls).toEqual(['attachmentButton', 'mentionButton', 'researchMode']);
  });

  it('keeps the context meter in the panel behind the status line ring', () => {
    expect(html).toContain('id="contextRing"');
    expect(html.split('id="composerContext"')).toHaveLength(2);
    expect(html.indexOf('id="composerContext"')).toBeGreaterThan(html.indexOf('id="contextPanel"'));
  });

  it('sends with a labelled stroke icon rather than a font glyph', () => {
    const send = /<button id="sendButton"[\s\S]*?<\/button>/u.exec(html)?.[0];
    expect(send, 'send button is missing').toBeDefined();
    expect(send).toContain('aria-label="Send message"');
    expect(send).toContain('title="Send · Ctrl/⌘ + Enter"');
    expect(send).toContain('id="sendButtonLabel"');
    expect(send).toContain('<svg class="claw-icon"');
    expect(send).not.toContain('↑');
  });

  it('keeps one slim header and puts the model details once, in the add menu', () => {
    const header = /<header id="workspaceBar"[\s\S]*?<\/header>/u.exec(html)?.[0] ?? '';
    const menu = header.slice(header.indexOf('id="workspaceMenu" '));
    for (const id of ['conversationTitle', 'newChatButton', 'historySelect', 'backendDot']) {
      expect(header).toContain(`id="${id}"`);
      expect(menu).not.toContain(`id="${id}"`);
    }
    for (const id of ['refreshModelsButton', 'languageButton', 'sessionButton']) {
      expect(menu).toContain(`id="${id}"`);
    }
    const addMenu = html.slice(html.indexOf('class="secondary-controls"'));
    for (const id of ['routeToggle', 'routeRail', 'conversationTokenMeter']) {
      expect(menu).not.toContain(`id="${id}"`);
      expect(addMenu).toContain(`id="${id}"`);
      expect(html.split(`id="${id}"`)).toHaveLength(2);
    }
    expect(html).toContain('<span id="activeModeBadge" hidden>');
  });

  it('keeps the bypass warning on the panel, outside the closed menu', () => {
    const at = html.indexOf('id="bypassBadge"');
    expect(at).toBeGreaterThan(html.indexOf('id="workspaceBar"'));
    expect(at).toBeLessThan(html.indexOf('id="workspaceActions"'));
  });

  it('gives every approval kind a translated badge and lets text pick its direction', () => {
    for (const kind of [
      'command',
      'command-execution',
      'edit-generation',
      'final-diff',
      'web-text-final-diff',
      'protected-final-diff',
      'external-final-diff',
      'workspace-context',
      'enable-full-access',
      'runtime-effect',
      'undo',
    ]) {
      expect(html).toContain(`data-approval-kind-${kind}="`);
    }
    for (const id of ['prompt', 'approvalTitle', 'approvalMessage']) {
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*dir="auto"`, 'u'));
    }
  });

  it('offers a theme control and a collapsible header menu', () => {
    expect(html).toContain('id="themeMode"');
    expect(html).toContain('value="system"');
    expect(html).toContain('id="workspaceMenu"');
    expect(html).toContain('id="workspaceMenuToggle"');
    expect(html).toContain('aria-controls="workspaceMenu"');
    expect(html).toContain('aria-label="More actions"');
  });

  it('ships the strings the webview needs for dismissible warnings and refresh feedback', () => {
    for (const attribute of [
      'data-dismiss="Dismiss"',
      'data-dont-show-again="Don\'t show again"',
      'data-refreshing-models="Refreshing models…"',
      'data-models-refreshed="Model list updated"',
    ]) {
      expect(html).toContain(attribute);
    }
  });

  it('gives every one-line control a title so nothing is silently clipped', () => {
    for (const id of [
      'historySelect',
      'modelSelect',
      'runMode',
      'effortMode',
      'speedMode',
      'contextMode',
      'researchMode',
      'themeMode',
    ]) {
      const select = new RegExp(`<select id="${id}"[^>]*>`, 'u').exec(html)?.[0];
      expect(select, `${id} is missing from the markup`).toBeDefined();
      expect(select, `${id} has no title`).toMatch(/title="[^"]+"/u);
    }
  });

  it('keeps accessible landmarks and a strict nonce-based CSP without inline handlers', () => {
    expect(html).toContain('href="#backendUrlInput"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).not.toContain('id="conversation" class="conversation execution-spine" aria-live');
    expect(html).toContain('<html lang="en" dir="ltr">');
    expect(html).toContain("script-src 'nonce-test-nonce'");
    expect(html).not.toMatch(/<[^>]+\son[a-z]+=/iu);
  });
});

describe('attachment refusal strings', () => {
  const html = renderChatMarkup({
    cspSource: 'vscode-webview://test',
    language: 'en',
    logoUri: 'vscode-webview://test/icon.png',
    nonce: 'test-nonce',
    scriptUri: 'vscode-webview://test/chat.js',
    styleUri: 'vscode-webview://test/chat.css',
    translate: (message) => message,
  });

  // The webview reads its reasons from this dataset. Without the string the
  // secret refusal falls back to the generic invalid-request error, which names
  // neither the file nor the cause.
  it('carries a localized reason for a secret-bearing attachment', () => {
    expect(html).toContain(
      'data-attachment-secret-blocked="This file looks like it holds a secret and cannot be attached."',
    );
  });
});
