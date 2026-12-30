/** The tab holding the sidebar's conversation, until a new one is started there. */
export class SidebarConversation {
  private tab: string | undefined;

  constructor(
    private readonly threadOf: (sessionId: string) => string | undefined,
    private readonly post: (message: unknown) => unknown,
  ) {}

  /** The session whose thread a prompt from `sourceSessionId` continues. */
  seatOf(sourceSessionId: string, sidebarId: string): string | undefined {
    return sourceSessionId === sidebarId ? this.tab : sourceSessionId;
  }

  /** The sidebar's follow-ups stay in one conversation; a closed tab starts another. */
  async resolve(isOpen: (id: string) => boolean, open: () => Promise<string>): Promise<string> {
    if (this.tab !== undefined && isOpen(this.tab)) return this.tab;
    this.tab = await open();
    return this.tab;
  }

  /** The sidebar shows its conversation without owning a session, so it is told which one it is. */
  async tell(): Promise<void> {
    if (this.tab === undefined) return;
    await this.post({ type: 'sidebarThread', threadId: this.threadOf(this.tab) });
  }

  async show(sessionId: string): Promise<void> {
    this.hold(sessionId);
    await this.tell();
  }

  async changed(sessionId: string): Promise<void> {
    if (sessionId === this.tab) await this.tell();
  }

  hold(sessionId: string | undefined): void {
    this.tab = sessionId;
  }

  /** A tab moved to another conversation no longer holds the sidebar's. */
  release(sessionId: string): void {
    if (this.tab === sessionId) this.tab = undefined;
  }
}
