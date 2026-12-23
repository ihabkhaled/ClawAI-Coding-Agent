/** What a platform is for; the picker groups by it. */
export type PlatformCategory =
  | 'code-hosting'
  | 'ci-cd'
  | 'project-management'
  | 'documents'
  | 'communication'
  | 'design'
  | 'diagrams'
  | 'cloud'
  | 'database'
  | 'observability'
  | 'security'
  | 'testing'
  | 'data-analytics'
  | 'payments-crm'
  | 'ai-ml'
  | 'developer-tools';

/** Who publishes the server. Shown to the user before anything is connected. */
export type PlatformPublisher = 'vendor' | 'community';

/** How the user proves who they are. No value of any kind is ever stored in the catalogue. */
export type PlatformSignIn =
  /** The server runs the MCP OAuth flow. `needsClientId`: the vendor requires a registered client. */
  | {
      readonly kind: 'oauth';
      readonly needsClientId: boolean;
      /** The vendor also issues a client secret. It is asked for once and kept in SecretStorage only. */
      readonly clientSecret?: 'optional' | 'required';
      readonly scopes?: readonly string[];
      /** Written only when the vendor's own metadata cannot be used; both come from the vendor's page. */
      readonly endpoints?: { readonly authorization: string; readonly token: string };
    }
  /** A token the user pastes once into a password box; it is kept in SecretStorage only. */
  | {
      readonly kind: 'token';
      /** Where the token goes: the `Authorization: Bearer` header, a named header, or a named variable. */
      readonly placement:
        | { readonly in: 'bearer' }
        /** `Authorization: Basic`, from a user name the user types and the token. */
        | { readonly in: 'basic' }
        /** `prefix` goes before the token, such as `ApiKey `; `Authorization` is allowed here. */
        | { readonly in: 'header'; readonly name: string; readonly prefix?: string }
        | { readonly in: 'env'; readonly name: string };
      /** The vendor page where the user creates the token. */
      readonly createUrl: string;
    }
  | { readonly kind: 'none' };

/** A value the user types while connecting, such as a site or project name. Never a secret. */
export interface PlatformInput {
  readonly id: string;
  readonly label: string;
  readonly placeholder?: string;
  /** Anchored regular expression source the value must match. */
  readonly pattern: string;
}

export type PlatformTransport =
  /** `{id}` in the address is replaced by the checked, URL-encoded input of that id. */
  | { readonly kind: 'http'; readonly url: string }
  /** Exact argument list, no shell. Packages carry an exact version. */
  | {
      readonly kind: 'stdio';
      readonly command: 'npx' | 'uvx' | 'docker';
      readonly args: readonly string[];
      /** Non-secret variables; values may use `{id}`. */
      readonly env?: Readonly<Record<string, string>>;
    };

export interface PlatformEntry {
  /** Lower case, digits and dashes; also the MCP server name written to the settings. */
  readonly id: string;
  readonly name: string;
  readonly category: PlatformCategory;
  /** One plain sentence, at most 120 characters. */
  readonly summary: string;
  readonly publisher: PlatformPublisher;
  readonly transport: PlatformTransport;
  /**
   * Addresses this entry had in an earlier release, same form as the current one
   * (`{id}` allowed). A connection written with one of them still counts as this
   * platform's, not as edited or as someone else's, after the vendor moves its server.
   * Only an `http` entry has them.
   */
  readonly previousUrls?: readonly string[];
  readonly signIn: PlatformSignIn;
  readonly inputs?: readonly PlatformInput[];
  /** The official page that states the address, the package and the sign-in. */
  readonly docsUrl: string;
  /** The day that page was read, `YYYY-MM-DD`. */
  readonly checkedOn: string;
}
