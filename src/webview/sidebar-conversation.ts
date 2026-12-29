/** The tab holding the sidebar's conversation, until a new one is started there. */
export class SidebarConversation {
  private tab: string | undefined;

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

  hold(sessionId: string | undefined): void {
    this.tab = sessionId;
  }

  /** A tab moved to another conversation no longer holds the sidebar's. */
  release(sessionId: string): void {
    if (this.tab === sessionId) this.tab = undefined;
  }
}
