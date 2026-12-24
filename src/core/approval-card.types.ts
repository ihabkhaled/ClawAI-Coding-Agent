/** The few words a card adds around a call's own argument names, translated by the host. */
export interface ApprovalCardLabels {
  readonly host: (value: string) => string;
  readonly page: (origin: string) => string;
  readonly pageUnknown: () => string;
  readonly remoteCommand: (value: string) => string;
  readonly mcpServer: (value: string) => string;
  readonly mcpTool: (value: string) => string;
  readonly mcpTargets: (value: string) => string;
  readonly fingerprint: (value: string) => string;
}
