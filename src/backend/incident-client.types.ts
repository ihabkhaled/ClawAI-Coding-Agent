import type { IntegrationRequester } from './integration-contracts';

/** The part of `BackendClient` the incident routes need. */
export interface IncidentBackendPort {
  readonly integrationRequest: IntegrationRequester;
  currentAccessToken(): Promise<string | undefined>;
  authorizationUrl(path: string): string;
}

/** What this machine proves itself with. `sign` returns an Ed25519 signature, base64url. */
export interface IncidentSigner {
  readonly installationId: string;
  readonly publicKey: string;
  sign(text: string): string;
}

export interface IncidentClientTuning {
  readonly fetcher?: typeof fetch;
  readonly now?: () => number;
  readonly nonce?: () => string;
}

/** One report as the server stored it; every field is shown to the user as it came. */
export type OwnIncidentEvent = Readonly<Record<string, unknown>>;

export interface OwnIncidentEvents {
  readonly items: readonly OwnIncidentEvent[];
  /** True when more exist than were read. */
  readonly more: boolean;
}
