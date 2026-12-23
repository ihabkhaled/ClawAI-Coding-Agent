/** SecretStorage, narrowed to what the installation key needs. */
export interface InstallationKeySecretPort {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

/** This machine's signing key for one account. The private half never leaves SecretStorage. */
export interface InstallationKey {
  /** A random id: it names this installation, not the person or the computer. */
  readonly installationId: string;
  /** The 32 raw bytes, base64url. */
  readonly publicKey: string;
  /** PKCS #8 DER, base64url. */
  readonly privateKey: string;
  /** The server's id for the key, once it is registered. */
  readonly keyId?: string | undefined;
}
