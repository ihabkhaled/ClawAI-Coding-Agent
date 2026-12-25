import { randomBytes, randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import {
  createChatSession,
  DEFAULT_CHAT_SUBJECT,
  deriveConversationSubject,
} from '../core/chat-session';
import { rememberClosedSession, takeClosedSession } from '../core/closed-session-stack';
import { resolvePlacementColumn } from '../core/panel-placement';
import { redactReasoningEvent } from '../core/reasoning-visibility';
import { editorAccountUsageRows } from '../services/account-usage-wording';

import { CompactionOfferHost } from './chat-compaction-offer-host';
import { toCompareLiveMessage } from './chat-compare-message';
import { CHAT_EXTRAS, ChatExtraRouter, ExtraStateDiff, extraStateMessages } from './chat-extras';
import { publicHistoryMessage } from './chat-history-message';
import {
  inboundMessageSchema,
  promptRequestId,
  type ControlMessage,
  type InboundMessage,
  type PromptMessage,
} from './chat-inbound-message';
import { renderChatMarkup } from './chat-markup';
import { toPublicChatState } from './chat-public-state';
import { handleSelectionControl } from './chat-selection-control';
import { ChatSessionRegistry } from './chat-session-registry';
import { markSessionRead, syncSessions } from './chat-session-sync';
import { PanelReady } from './panel-ready';
import { runPromptAdmissionFlow } from './prompt-admission-flow';
import { requestScope } from './request-scope';
import { runSetupAction } from './setup-action';

import type { ChatMessage } from '../backend/contracts';
import type { BrowserScreenshotAttachment } from '../core/browser-reference.types';
import type { ClosedSession } from '../core/closed-session-stack.types';
import type { CompareLiveChange } from '../core/compare-lane-accumulator.types';
import type { ExtensionSnapshot, ExtensionState } from '../core/extension-state';
import type { CompactionOfferMessage } from './chat-compaction-offer.types';
import type { PlacementMemory } from './chat-placement.types';
import type { ChatViewActions } from './chat-view-actions';

const SIDEBAR_SESSION_ID = 'sidebar';

class RequestBindingError extends Error {}

/** The public state plus the account usage rows, translated here where the editor's language is known. */
function panelState(snapshot: ExtensionSnapshot) {
  return { ...toPublicChatState(snapshot), accountUsage: editorAccountUsageRows(snapshot) };
}

function isPromptMessage(request: InboundMessage): request is PromptMessage {
  return request.type === 'agent' || request.type === 'compare' || request.type === 'send';
}

export class ChatViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private readonly panels = new PanelReady();
  private readonly sessions = new ChatSessionRegistry<vscode.WebviewPanel>();
  /** Sessions the user closed, most recent first, so one can be brought back. */
  private closedSessions: ClosedSession[] = [];
  private view: vscode.WebviewView | null = null;
  /** Where a feature listens for its own panel messages; see `chat-extras.types.ts`. */
  readonly extras = new ChatExtraRouter();
  private readonly extraChanges = new ExtraStateDiff();
  private readonly offers = new CompactionOfferHost({
    panels: () => this.sessions.list(),
    abandoned: (requestId) => this.actions.compactionOfferAbandoned(requestId),
    decide: (requestId, accept) => this.actions.compactionDecision(requestId, accept),
    broadcast: (message) => this.broadcast(message),
  });
  private readonly unsubscribe: () => void;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly state: ExtensionState,
    private readonly actions: ChatViewActions,
    private readonly placement?: PlacementMemory,
  ) {
    this.unsubscribe = state.subscribe((snapshot) => {
      syncSessions(this.sessions, snapshot);
      void this.broadcast({ type: 'state', state: panelState(snapshot) });
      for (const message of this.extraChanges.changed(extraStateMessages(snapshot))) {
        void this.broadcast(message);
      }
    });
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.configureWebview(view.webview, SIDEBAR_SESSION_ID);
    view.onDidDispose(() => {
      this.view = null;
    });
    void this.postStateTo(view.webview);
  }

  /**
   * The conversation a palette command should act on.
   *
   * The panel the user is looking at, or the most recently touched session if
   * they are looking at something else entirely. A command run from the
   * palette has no other way to know which conversation was meant.
   */
  activeThreadId(): string | undefined {
    const sessions = this.sessions.list();
    const active = sessions.find((session) => session.target.active);
    const recent = [...sessions].sort(
      (left, right) => right.descriptor.updatedAt - left.descriptor.updatedAt,
    )[0];
    return (active ?? recent)?.descriptor.threadId;
  }

  async reveal(): Promise<string> {
    return this.createEditorSession();
  }

  async revealThread(threadId: string, title: string): Promise<string> {
    const sessionId = await this.createEditorSession(title, threadId);
    await this.actions.openThread({ sessionId, threadId });
    return sessionId;
  }

  bindRequest(requestId: string, sessionId: string): boolean {
    return this.sessions.bindRequest(requestId, sessionId);
  }

  releaseRequest(requestId: string): void {
    this.sessions.releaseRequest(requestId);
  }

  dropRequest(requestId: string): void {
    const owner = this.sessions.requestOwner(requestId);
    if (owner !== undefined) {
      void this.panels.post(owner.target.webview, { type: 'requestDropped', requestId });
    }
  }

  resetAccountState(): void {
    const sessions = this.sessions.resetAccountState(DEFAULT_CHAT_SUBJECT, Date.now());
    for (const session of sessions) {
      session.target.title = DEFAULT_CHAT_SUBJECT;
      void session.target.webview.postMessage({ type: 'session', session: session.descriptor });
    }
    void this.broadcast({ type: 'accountReset' });
  }

  async titleSessionFromPrompt(sessionId: string, prompt: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session?.descriptor.subject === DEFAULT_CHAT_SUBJECT) {
      await this.updateSession(sessionId, { subject: deriveConversationSubject(prompt) });
    }
  }

  async updateSession(
    sessionId: string,
    patch: { subject?: string; threadId?: string },
  ): Promise<void> {
    const before = this.sessions.get(sessionId)?.descriptor.threadId;
    const session = this.sessions.update(sessionId, { ...patch, updatedAt: Date.now() });
    if (session === undefined) {
      return;
    }
    session.target.title = session.descriptor.subject;
    await session.target.webview.postMessage({ type: 'session', session: session.descriptor });
    await this.offers.sessionChanged(before, session);
  }

  async postHistory(sessionId: string, messages: ChatMessage[]): Promise<void> {
    await this.postToSession(sessionId, {
      type: 'historyLoaded',
      messages: messages.map(publicHistoryMessage),
    });
  }

  /**
   * The one door every stream event goes through on its way to the panel, and
   * therefore the only place where a model's private reasoning can be dropped
   * once instead of by convention in four producers.
   */
  async postEvent(event: Record<string, unknown>, requestId?: string): Promise<void> {
    await this.postForRequest(
      { type: 'streamEvent', event: redactReasoningEvent(event), ...requestScope(requestId) },
      requestId,
    );
  }

  /**
   * One live Compare update: a lane card filling in, or the judge's verdict.
   * It is built from the collector's own fold and checked before it is posted,
   * and it carries no reasoning text, so nothing here needs redacting.
   */
  async postCompareLive(change: CompareLiveChange, requestId: string): Promise<void> {
    const message = toCompareLiveMessage(change, requestId);
    if (message !== null) {
      await this.postForRequest(message, requestId);
    }
  }

  /** A turn started by an editor command, so the panel can show what comes back. */
  async postCommandTurn(requestId: string, content: string, modelLabel: string): Promise<void> {
    await this.postForRequest({ type: 'commandTurn', requestId, content, modelLabel }, requestId);
  }

  async postResult(result: unknown, requestId?: string): Promise<void> {
    await this.postForRequest({ type: 'result', result, ...requestScope(requestId) }, requestId);
  }

  async postError(message: string, requestId?: string): Promise<void> {
    await this.postForRequest({ type: 'error', message, ...requestScope(requestId) }, requestId);
  }

  async postNotice(message: string): Promise<void> {
    await this.broadcast({ type: 'notice', message });
  }

  /**
   * Puts text into the composer for the user to send, rather than sending it.
   *
   * Attaching terminal output is the user gathering evidence, not asking a
   * question. Sending it for them would decide what the question was.
   */
  async appendToComposer(text: string): Promise<void> {
    await this.broadcast({ type: 'appendToComposer', text });
  }

  /**
   * Shows the non-modal "summarize and continue" card in the panel that holds
   * this conversation. False when no open panel does, so the caller can fall
   * back to the modal instead of losing the offer.
   */
  async postCompactionOffer(offer: Omit<CompactionOfferMessage, 'type'>): Promise<boolean> {
    return this.offers.post(offer);
  }

  /** Whether an open panel is showing this conversation. */
  holdsThread(threadId: string): boolean {
    return this.offers.holds(threadId);
  }

  /** A host-made file (a browser screenshot) joins the composer's own attachments. */
  async attachToComposer(attachment: BrowserScreenshotAttachment): Promise<void> {
    await this.broadcast({ type: 'attachToComposer', attachment });
  }

  dispose(): void {
    this.unsubscribe();
    this.sessions.dispose();
    this.view = null;
  }

  /**
   * Brings back the session closed most recently, or reports that there is
   * none. Closing is the one destructive action a tab bar makes trivial, so
   * it is the one that most needs an undo.
   */
  async reopenClosedSession(): Promise<string | undefined> {
    const taken = takeClosedSession(this.closedSessions);
    if (taken === undefined) return undefined;
    this.closedSessions = taken.remaining;
    return this.createEditorSession(taken.entry.subject, taken.entry.threadId);
  }

  /** The remembered column while it still exists, otherwise the active one. */
  private placementColumn(): vscode.ViewColumn {
    const columns = vscode.window.tabGroups.all.map((group) => group.viewColumn);
    const remembered = resolvePlacementColumn(this.placement?.get(), columns);
    const { One, Two, Three, Four, Five, Six, Seven, Eight, Nine, Active } = vscode.ViewColumn;
    // Only a concrete column can be remembered, so map the number to its enum member.
    return (
      [One, Two, Three, Four, Five, Six, Seven, Eight, Nine].find(
        (column) => column === remembered,
      ) ?? Active
    );
  }

  private async createEditorSession(
    title = DEFAULT_CHAT_SUBJECT,
    threadId?: string,
  ): Promise<string> {
    const sessionId = randomUUID();
    const descriptor = {
      ...createChatSession(sessionId),
      subject: title,
      threadId,
    };
    const panel = vscode.window.createWebviewPanel(
      'clawAI.chatEditor',
      title,
      this.placementColumn(),
      {
        enableScripts: true,
        localResourceRoots: this.localResourceRoots(),
        retainContextWhenHidden: true,
      },
    );
    panel.iconPath = {
      dark: vscode.Uri.joinPath(this.extensionUri, 'resources', 'claw-dark.svg'),
      light: vscode.Uri.joinPath(this.extensionUri, 'resources', 'claw-light.svg'),
    };
    this.sessions.add(descriptor, panel);
    this.configureWebview(panel.webview, sessionId);
    panel.onDidChangeViewState(() => {
      if (panel.active) markSessionRead(this.sessions, sessionId);
      if (panel.viewColumn !== undefined) this.placement?.remember(panel.viewColumn);
    });
    panel.onDidDispose(() => {
      const closed = this.sessions.get(sessionId)?.descriptor;
      if (closed !== undefined) {
        this.closedSessions = rememberClosedSession(this.closedSessions, {
          subject: closed.subject,
          threadId: closed.threadId,
          closedAt: Date.now(),
        });
      }
      this.sessions.remove(sessionId);
      void this.offers.abandon(closed?.threadId);
    });
    await this.postStateTo(panel.webview);
    await panel.webview.postMessage({ type: 'session', session: descriptor });
    await this.offers.redeliver({ descriptor, target: panel });
    return sessionId;
  }

  private async handleMessage(
    message: unknown,
    sourceSessionId: string,
    sourceWebview: vscode.Webview,
  ): Promise<void> {
    if (await this.handleExtra(message, sourceSessionId, sourceWebview)) return;
    const parsed = inboundMessageSchema.safeParse(message);
    if (!parsed.success) {
      const requestId = promptRequestId(message);
      await sourceWebview.postMessage({
        type: 'error',
        message: vscode.l10n.t('The ClawAI view sent an invalid request.'),
        ...(requestId === undefined ? {} : { requestId }),
      });
      return;
    }
    const request = parsed.data;
    try {
      await this.dispatchMessage(request, sourceSessionId, sourceWebview);
    } catch (error: unknown) {
      await this.handleMessageError(error, request, sourceWebview);
    }
  }

  /** Posts one extra's payload to every open panel. */
  async postExtra(extra: string, payload: unknown): Promise<void> {
    await this.broadcast({ type: 'extra', extra, payload });
  }

  private async handleExtra(message: unknown, sessionId: string, webview: vscode.Webview) {
    try {
      return await this.extras.handle(message, sessionId, (answer) => webview.postMessage(answer));
    } catch (error: unknown) {
      const text = error instanceof Error ? error.message : vscode.l10n.t('ClawAI request failed.');
      await webview.postMessage({ type: 'error', message: text });
      // The panel only tells a screen reader; a sighted person has to be told as well.
      void vscode.window.showErrorMessage(text);
      return true;
    }
  }

  private async dispatchMessage(
    request: InboundMessage,
    sourceSessionId: string,
    sourceWebview: vscode.Webview,
  ): Promise<void> {
    if (request.type === 'ready') {
      await this.postStateTo(sourceWebview);
      const session = this.sessions.get(sourceSessionId);
      if (session !== undefined) {
        await sourceWebview.postMessage({ type: 'session', session: session.descriptor });
        await this.offers.redeliver(session);
      }
      await this.panels.ready(sourceWebview);
      return;
    }
    if (request.type === 'mentionQuery') {
      const suggestions = await this.actions.mentionSuggestions(request.text, request.caretIndex);
      await sourceWebview.postMessage({ type: 'mentionSuggestions', ...suggestions });
      return;
    }
    if (isPromptMessage(request)) {
      await this.handlePromptMessage(request, sourceSessionId);
      return;
    }
    await this.handleControlMessage(request, sourceSessionId);
  }

  private async handleMessageError(
    error: unknown,
    request: InboundMessage,
    sourceWebview: vscode.Webview,
  ): Promise<void> {
    const message =
      error instanceof Error ? error.message : vscode.l10n.t('ClawAI request failed.');
    if (error instanceof RequestBindingError || !isPromptMessage(request)) {
      await sourceWebview.postMessage({ type: 'error', message });
      return;
    }
    const owner = this.sessions.requestOwner(request.requestId);
    await (owner?.target.webview ?? sourceWebview).postMessage({
      type: 'error',
      message,
      requestId: request.requestId,
    });
    this.releaseRequest(request.requestId);
  }

  private async handleControlMessage(
    request: ControlMessage,
    sourceSessionId: string,
  ): Promise<void> {
    if (await this.handleRuntimeControl(request)) return;
    if (await this.handleSessionControl(request)) return;
    if (await this.handlePanelReport(request, sourceSessionId)) return;
    if (request.type === 'undo') {
      await this.actions.undo();
    } else if (request.type === 'newChat') {
      await this.reveal();
    } else if (request.type === 'refreshModels') {
      await this.actions.refreshModels();
    } else if (request.type === 'reviewChanges') {
      await this.actions.reviewChanges(request.previewId);
    } else if (request.type === 'selectHistory') {
      await this.selectHistory(sourceSessionId, request.threadId);
    } else if (request.type === 'removeQueued') {
      await this.actions.removeQueued(request.requestId);
    } else if (request.type === 'resolveApproval') {
      await this.actions.resolveApproval(request.requestId, request.approved);
    } else if (request.type === 'answerQuestion') {
      this.actions.answerQuestion(request.requestId, request.selection);
    } else {
      await handleSelectionControl(this.actions, request, () => this.postState());
    }
  }

  /**
   * The messages the panel sends on its own, rather than because someone
   * clicked. Grouped so the click dispatcher stays one readable chain.
   */
  private async handlePanelReport(
    request: ControlMessage,
    sourceSessionId: string,
  ): Promise<boolean> {
    if (request.type === 'conversationTokens') {
      await this.actions.conversationTokens(request.threadId, request.tokens);
    } else if (request.type === 'dropUris') {
      await this.actions.dropUris(request.uriList, request.shiftKey);
    } else if (request.type === 'dictationUnavailable') {
      await this.actions.dictationUnavailable(request.code);
    } else if (request.type === 'rewindToMessage') {
      await vscode.commands.executeCommand('clawAI.rewindConversation', {
        sessionId: sourceSessionId,
        messageId: request.messageId,
      });
    } else if (request.type === 'attachBrowserState') {
      await vscode.commands.executeCommand('clawAI.attachBrowserState');
    } else if (request.type === 'openFolder') {
      await this.actions.openFolder();
    } else if (request.type === 'setupAction') await runSetupAction(request.action);
    else return false;
    return true;
  }

  private async handleSessionControl(request: ControlMessage): Promise<boolean> {
    if (request.type === 'connect') await this.actions.connect(request);
    else if (request.type === 'logout') await this.actions.logout();
    else if (request.type === 'cancel') await this.actions.cancel(request.requestId);
    else return this.offers.handleReport(request);
    return true;
  }

  private async handleRuntimeControl(request: ControlMessage): Promise<boolean> {
    if (request.type === 'runtimePause') await this.actions.runtimePause();
    else if (request.type === 'runtimeResume') await this.actions.runtimeResume();
    else if (request.type === 'runtimeStop') await this.actions.runtimeStop();
    else if (request.type === 'runtimeSteer') await this.actions.runtimeSteer(request.message);
    else return false;
    return true;
  }

  private async handlePromptMessage(
    request: PromptMessage,
    sourceSessionId: string,
  ): Promise<void> {
    const bound = await runPromptAdmissionFlow({
      bindRequest: (sessionId) => this.bindRequest(request.requestId, sessionId),
      captureAdmission: (threadId) => this.actions.captureAdmission(threadId),
      dispatch: async (admission, sessionId) => {
        if (request.type === 'compare') {
          await this.actions.compare({ ...request, admission, sessionId });
        } else if (request.type === 'agent') {
          await this.actions.agent({ ...request, admission, sessionId });
        } else {
          await this.actions.send({ ...request, admission, sessionId });
        }
      },
      resolveSession: () =>
        sourceSessionId === SIDEBAR_SESSION_ID ? this.reveal() : Promise.resolve(sourceSessionId),
      threadId: this.sessions.get(sourceSessionId)?.descriptor.threadId,
      titleSession: (sessionId) => this.titleSessionFromPrompt(sessionId, request.content),
    });
    if (!bound) {
      throw new RequestBindingError(vscode.l10n.t('The ClawAI view sent an invalid request.'));
    }
  }

  private async selectHistory(sourceSessionId: string, threadId: string): Promise<void> {
    const thread = this.state.snapshot.history.find((entry) => entry.id === threadId);
    if (thread === undefined) {
      throw new Error(vscode.l10n.t('That ClawAI conversation is no longer available.'));
    }
    const trimmedTitle = thread.title?.trim();
    const title =
      trimmedTitle === undefined || trimmedTitle.length === 0
        ? vscode.l10n.t('Untitled conversation')
        : trimmedTitle;
    if (sourceSessionId === SIDEBAR_SESSION_ID) {
      await this.revealThread(threadId, title);
      return;
    }
    await this.updateSession(sourceSessionId, {
      subject: title,
      threadId,
    });
    await this.actions.openThread({ sessionId: sourceSessionId, threadId });
  }

  private async broadcast(message: unknown): Promise<void> {
    await Promise.all([
      this.view?.webview.postMessage(message),
      ...this.sessions.list().map((session) => session.target.webview.postMessage(message)),
    ]);
  }

  private async postForRequest(message: unknown, requestId?: string): Promise<void> {
    if (requestId === undefined) {
      await this.broadcast(message);
      return;
    }
    const owner = this.sessions.requestOwner(requestId);
    await Promise.all([
      owner && this.panels.post(owner.target.webview, message),
      this.view?.webview.postMessage(message),
    ]);
  }

  private async postState(): Promise<void> {
    await this.broadcast({ type: 'state', state: panelState(this.state.snapshot) });
  }

  private async postStateTo(webview: vscode.Webview): Promise<void> {
    await webview.postMessage({ type: 'state', state: panelState(this.state.snapshot) });
    for (const message of extraStateMessages(this.state.snapshot)) {
      await webview.postMessage(message);
    }
  }

  private async postToSession(sessionId: string, message: unknown): Promise<void> {
    await this.sessions.get(sessionId)?.target.webview.postMessage(message);
  }

  private configureWebview(webview: vscode.Webview, sessionId: string): void {
    webview.options = { enableScripts: true, localResourceRoots: this.localResourceRoots() };
    webview.html = this.html(webview);
    webview.onDidReceiveMessage((message: unknown) => {
      void this.handleMessage(message, sessionId, webview);
    });
  }

  private html(webview: vscode.Webview): string {
    const nonce = randomBytes(24).toString('base64url');
    const uri = (...path: string[]): string =>
      webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, ...path)).toString();
    return renderChatMarkup({
      cspSource: webview.cspSource,
      language: vscode.env.language,
      logoUri: uri('resources', 'icon.png'),
      nonce,
      scriptUri: uri('media', 'chat.js'),
      styleUri: uri('media', 'chat.css'),
      extras: CHAT_EXTRAS.map(({ id }) => ({
        scriptUri: uri('media', 'extras', `${id}.js`),
        styleUri: uri('media', 'extras', `${id}.css`),
      })),
      translate: (message) => vscode.l10n.t(message),
    });
  }

  private localResourceRoots(): vscode.Uri[] {
    return [
      vscode.Uri.joinPath(this.extensionUri, 'media'),
      vscode.Uri.joinPath(this.extensionUri, 'resources'),
    ];
  }
}
