/** What reading a prompt file gave: its bytes, the reason it could not be read, or that it is over the limit. */
export type PromptFileRead =
  { readonly bytes: Uint8Array } | { readonly failure: string } | { readonly tooLarge: true };

/** Where `--prompt-file` reads from; replaced in tests so none needs a real standard input. */
export interface PromptFileReaders {
  /** Reads one file, refusing one over `maxBytes` before reading it into memory. */
  readFile(file: string, maxBytes: number): PromptFileRead;
  /** Everything on standard input, to the end. */
  readStdin(): Uint8Array;
  stdinIsTty(): boolean;
}
