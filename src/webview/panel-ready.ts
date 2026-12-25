import type * as vscode from 'vscode';

/**
 * A new chat tab drops whatever is posted before its script says "ready". A turn
 * started by a command, and everything after it, waits here until then.
 */
export class PanelReady {
  private readonly loaded = new WeakSet<vscode.Webview>();
  private readonly waiting = new WeakMap<vscode.Webview, unknown[]>();

  async post(webview: vscode.Webview, message: unknown): Promise<void> {
    const startsTurn = (message as { type?: unknown }).type === 'commandTurn';
    let queue = this.waiting.get(webview);
    if (queue === undefined && startsTurn && !this.loaded.has(webview)) {
      queue = [];
      this.waiting.set(webview, queue);
    }
    if (queue === undefined) await webview.postMessage(message);
    else queue.push(message);
  }

  async ready(webview: vscode.Webview): Promise<void> {
    const queue = this.waiting.get(webview) ?? [];
    // Posted before the queue goes, so a later message cannot overtake an earlier one.
    for (const message of queue) await webview.postMessage(message);
    this.loaded.add(webview);
    this.waiting.delete(webview);
  }
}
