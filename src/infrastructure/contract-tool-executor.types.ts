/** What the contract tool reads from the user's own settings, live. */
export interface ContractToolSettings {
  readonly enabled: () => boolean;
  readonly httpAllowHosts: () => readonly string[];
}
