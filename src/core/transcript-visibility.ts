/** The server marks rows that are not part of the conversation a person had, such as tool results. */
export function transcriptVisible<T extends object>(messages: readonly T[]): T[] {
  return messages.filter((message) => {
    const { metadata } = message as { metadata?: { transcriptHidden?: unknown } | null };
    return metadata?.transcriptHidden !== true;
  });
}
