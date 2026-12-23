/** Where an HTTP server expects its token. */
export type McpHttpCredentialPlacement =
  | { readonly in: 'bearer' }
  /** `Authorization: Basic` of the user name and the token. The user name is not a secret. */
  | { readonly in: 'basic'; readonly username: string }
  /** `prefix` is sent right before the token. */
  | { readonly in: 'header'; readonly name: string; readonly prefix?: string | undefined };

/** A local server reads its token from one named variable of its own environment. */
export interface McpStdioCredentialPlacement {
  readonly in: 'env';
  readonly name: string;
}

/**
 * Says THAT a server needs a token and where it goes. The value is never part
 * of a configuration: the user enters it, and it lives in SecretStorage.
 */
export interface McpHttpCredentialConfig {
  readonly placement: McpHttpCredentialPlacement;
}

export interface McpStdioCredentialConfig {
  readonly placement: McpStdioCredentialPlacement;
}

export type McpCredentialProblem = 'characters' | 'empty' | 'too-long' | 'too-short';
