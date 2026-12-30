import { prepareArtifact } from './artifact-publication';
import {
  CHAT_ONLY_FILE_FORMATS,
  FILE_CREATION_FORMATS,
  FILE_CREATION_MAX_PATH_CHARS,
  FILE_CREATION_MAX_SOURCE_CHARS,
  FILE_CREATION_MAX_TITLE_CHARS,
  FILE_CREATION_PROBLEMS,
} from './file-creation.constants';
import { isPackageManifest, isProtectedPath } from './protected-paths';
import { redactText } from './redaction';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type {
  ChatFileSpec,
  FileCreationFormat,
  FileCreationPlan,
  FileCreationProblem,
  FileCreationSource,
  FileSignature,
} from './file-creation.types';

/** Characters that hide or reorder a name, or that no file name on Windows may hold. */
const UNFIT_IN_PATH = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>"|?*]/u;

/** Any armored private key, whole or cut short. No flag `g`: `test` stays stateless. */
const PRIVATE_KEY_MARKER = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/u;

/** A zip local header, the name `mimetype` right after it, and its value close behind. */
const ZIP_HEADER = [0x50, 0x4b, 0x03, 0x04];
const ZIP_FIRST_NAME_OFFSET = 30;
const ZIP_FIRST_VALUE_WINDOW = 256;

/** A file that was not created, and why. The message is English; hosts translate `problem`. */
export class FileCreationError extends Error {
  constructor(
    readonly problem: FileCreationProblem,
    detail?: string,
  ) {
    super(
      detail === undefined
        ? FILE_CREATION_PROBLEMS[problem]
        : `${FILE_CREATION_PROBLEMS[problem]} ${detail}`,
    );
    this.name = 'FileCreationError';
  }
}

export function fileCreationFormats(): readonly FileCreationFormat[] {
  return Object.keys(FILE_CREATION_FORMATS) as FileCreationFormat[];
}

/** The extension and checks of a file the server made for an answer, by the server's own name. */
export function chatFileSpec(server: string | undefined): [string, ChatFileSpec] | undefined {
  return Object.entries<ChatFileSpec>({ ...FILE_CREATION_FORMATS, ...CHAT_ONLY_FILE_FORMATS }).find(
    ([, spec]) => spec.server === server,
  );
}

/** Every format as the `formats` operation answers it. */
export function fileCreationCatalog(): { format: string; mimeType: string; holds: string }[] {
  return Object.entries(FILE_CREATION_FORMATS).map(([format, spec]) => ({
    format,
    mimeType: spec.mimeType,
    holds: spec.holds,
  }));
}

/** The format a name such as `PDF`, `.docx` or `Markdown` means, or undefined. */
export function fileCreationFormat(name: string): FileCreationFormat | undefined {
  const wanted = name.trim().toLowerCase().replace(/^\./u, '');
  return fileCreationFormats().find(
    (format) => format === wanted || FILE_CREATION_FORMATS[format].aliases.includes(wanted),
  );
}

function extensionOf(name: string): string | undefined {
  const dot = name.lastIndexOf('.');
  return dot <= 0 || dot === name.length - 1 ? undefined : name.slice(dot + 1).toLowerCase();
}

/** Only a real extension counts here: `notes.word` is not a Word file name. */
function formatOfExtension(extension: string | undefined): FileCreationFormat | undefined {
  if (extension === 'htm') return 'html';
  if (extension === 'markdown') return 'md';
  return fileCreationFormats().find((format) => format === extension);
}

function isFitPath(path: string): boolean {
  return (
    path.length <= FILE_CREATION_MAX_PATH_CHARS &&
    !UNFIT_IN_PATH.test(path) &&
    !path.endsWith('/') &&
    isSafeRelativeWorkspacePath(path)
  );
}

/** The asked-for format, checked against the one the name already carries. */
function chosenFormat(
  asked: string | undefined,
  named: FileCreationFormat | undefined,
): FileCreationFormat {
  const format = asked === undefined ? named : fileCreationFormat(asked);
  if (format === undefined) throw new FileCreationError('unknown-format');
  if (named !== undefined && named !== format) throw new FileCreationError('format-mismatch');
  return format;
}

/**
 * Decides where a file goes and what it is, or refuses.
 *
 * The name written always ends in the format's own extension, so a file can
 * never be made to look like something it is not.
 */
export function planFileCreation(input: {
  readonly path: string;
  readonly format?: string | undefined;
  readonly protectedPaths?: readonly string[] | undefined;
}): FileCreationPlan {
  const path = normalizeWorkspacePath(input.path.trim());
  if (!isFitPath(path)) throw new FileCreationError('unsafe-path');
  const named = formatOfExtension(extensionOf(path.split('/').at(-1) ?? ''));
  const format = chosenFormat(input.format, named);
  const target = named === undefined ? `${path}.${format}` : path;
  if (isPackageManifest(target) || isProtectedPath(target, input.protectedPaths ?? [])) {
    throw new FileCreationError('protected-path');
  }
  const cut = target.lastIndexOf('/');
  return {
    path: target,
    name: target.slice(cut + 1),
    folder: cut === -1 ? '' : target.slice(0, cut),
    format,
    spec: FILE_CREATION_FORMATS[format],
  };
}

/** `docs/report.pdf` as `docs/report-2.pdf`. */
export function numberedPath(path: string, number: number): string {
  const dot = path.lastIndexOf('.');
  return `${path.slice(0, dot)}-${String(number)}${path.slice(dot)}`;
}

/**
 * The text that may be sent, with its credentials masked by the same two passes
 * a published page goes through. A credential that survives them stops here.
 */
export function prepareFileSource(content: string): FileCreationSource {
  if (content.trim() === '') throw new FileCreationError('empty-source');
  // Decided on the original text: masking hides a key block that has no end line.
  if (PRIVATE_KEY_MARKER.test(content)) throw new FileCreationError('secret-in-source');
  const prepared = prepareArtifact({ path: 'source.md', content });
  if (prepared.status === 'blocked') {
    if (prepared.reason === 'binary') throw new FileCreationError('binary-source');
    if (prepared.reason === 'too-large') throw new FileCreationError('source-too-large');
    throw new FileCreationError('secret-in-source');
  }
  if (prepared.content.length > FILE_CREATION_MAX_SOURCE_CHARS) {
    throw new FileCreationError('source-too-large');
  }
  return {
    content: prepared.content,
    bytes: prepared.bytes,
    redactedLines: prepared.redactedLines,
  };
}

/** The title as it may be sent: masked, on one line, within the server's limit. */
export function prepareFileTitle(title: string | undefined): string | undefined {
  if (title === undefined) return undefined;
  const line = redactText(title).replaceAll(/\s+/gu, ' ').trim();
  const kept = Array.from(line.slice(0, FILE_CREATION_MAX_TITLE_CHARS));
  // A cut can leave half of a surrogate pair, which is not valid text to send.
  if (/^[\uD800-\uDBFF]$/u.test(kept.at(-1) ?? '')) kept.pop();
  const result = kept.join('').trim();
  return result === '' ? undefined : result;
}

function startsWith(bytes: Uint8Array, expected: readonly number[]): boolean {
  return expected.every((value, index) => bytes[index] === value);
}

function isText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

function matchesSignature(bytes: Uint8Array, signature: FileSignature): boolean {
  if (signature.kind === 'text') return isText(bytes);
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (signature.kind === 'prefix') return view.indexOf(signature.text, 0, 'latin1') === 0;
  if (!startsWith(bytes, ZIP_HEADER)) return false;
  if (signature.kind === 'zip') {
    return signature.entry === undefined || view.includes(signature.entry, 0, 'latin1');
  }
  const head = view
    .subarray(ZIP_FIRST_NAME_OFFSET, ZIP_FIRST_NAME_OFFSET + ZIP_FIRST_VALUE_WINDOW)
    .toString('latin1');
  return head.startsWith('mimetype') && head.includes(signature.mimeType);
}

/** A document that carries macros: nothing here asks for one, so none is accepted. */
function carriesMacros(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes('vbaProject.bin');
}

/**
 * Whether the bytes really are a file of this format. The declared type and the
 * content must both agree: a proxy's error page, or a server that sent something
 * else, is not written under a name that promises a PDF.
 */
export function isFileOfFormat(
  bytes: Uint8Array,
  contentType: string | null,
  spec: ChatFileSpec,
): boolean {
  const declared = (contentType ?? '').split(';')[0]?.trim().toLowerCase();
  if (declared !== spec.mimeType || bytes.byteLength === 0) return false;
  if (!matchesSignature(bytes, spec.signature)) return false;
  return spec.signature.kind !== 'zip' || !carriesMacros(bytes);
}
