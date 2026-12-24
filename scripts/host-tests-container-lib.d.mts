export const HOST_TEST_IMAGE: string;
export const HOST_TEST_DOCKERFILE: string;
export const HOST_TEST_SCRIPT: string;
export function hostTestRunArgs(
  vscodeVersion?: string,
  lane?: string,
  name?: string,
  specs?: string[],
  repeat?: number | string,
): string[];
export function parseUntrackedList(output: string | null | undefined): string[];
export function sendArchives(
  first: NodeJS.ReadableStream,
  extra: Buffer,
  sink: NodeJS.WritableStream,
): void;
