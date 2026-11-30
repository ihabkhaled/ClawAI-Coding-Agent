/** The HTTP calls the sign-in needs, supplied by the transport. */
export interface HeadlessSignInPorts {
  /** A JSON POST under the transport's retry policy, with exactly the token given. */
  readonly post: <T>(path: string, body: unknown, token?: string) => Promise<T>;
  /** One attempt at ending a session; it reports nothing. */
  readonly endSession: (token: string) => Promise<void>;
}
