import type {
  ChatFileSpec,
  FileCreationFormat,
  FileCreationProblem,
  FileCreationSpec,
} from './file-creation.types';

export const FILE_CREATION_TOOL_NAME = 'workspace.create-file';

/** User-scope setting under `clawAI`; off unless the user turns it on. */
export const FILE_CREATION_SETTING = 'tools.createFilesEnabled';

/** The export route refuses longer text (`exportFileSchema`). */
export const FILE_CREATION_MAX_SOURCE_CHARS = 200_000;

/** The export route refuses a longer title. */
export const FILE_CREATION_MAX_TITLE_CHARS = 120;

/** The largest finished file accepted from the server. */
export const FILE_CREATION_MAX_FILE_BYTES = 32 * 1024 * 1024;

/** A source file bigger than this is not read at all. */
export const FILE_CREATION_MAX_SOURCE_BYTES = 1_048_576;

export const FILE_CREATION_MAX_PATH_CHARS = 1_024;

/** How many free names (`report-2.pdf`, `report-3.pdf`) are tried for a suggestion. */
export const FILE_CREATION_NAME_ATTEMPTS = 50;

const OPEN_XML = 'application/vnd.openxmlformats-officedocument';
const OPEN_DOCUMENT_TEXT = 'application/vnd.oasis.opendocument.text';

/**
 * Exactly the server's `EXPORT_FORMATS`, with the content type it answers with.
 * The other formats it knows are refused by the export route, so they are in
 * `CHAT_ONLY_FILE_FORMATS` instead.
 */
export const FILE_CREATION_FORMATS: Readonly<Record<FileCreationFormat, FileCreationSpec>> = {
  pdf: {
    server: 'PDF',
    mimeType: 'application/pdf',
    aliases: [],
    signature: { kind: 'prefix', text: '%PDF-' },
    holds: 'a laid-out document',
  },
  docx: {
    server: 'DOCX',
    mimeType: `${OPEN_XML}.wordprocessingml.document`,
    aliases: ['word', 'doc'],
    signature: { kind: 'zip', entry: 'word/document.xml' },
    holds: 'a Word document',
  },
  xlsx: {
    server: 'XLSX',
    mimeType: `${OPEN_XML}.spreadsheetml.sheet`,
    aliases: ['excel', 'xls', 'spreadsheet'],
    signature: { kind: 'zip', entry: 'xl/workbook.xml' },
    holds: 'the Markdown tables, as sheets',
  },
  pptx: {
    server: 'PPTX',
    mimeType: `${OPEN_XML}.presentationml.presentation`,
    aliases: ['powerpoint', 'ppt', 'slides'],
    signature: { kind: 'zip', entry: 'ppt/presentation.xml' },
    holds: 'slides, split at the headings',
  },
  odt: {
    server: 'ODT',
    mimeType: OPEN_DOCUMENT_TEXT,
    aliases: ['opendocument'],
    signature: { kind: 'typed-zip', mimeType: OPEN_DOCUMENT_TEXT },
    holds: 'an OpenDocument text',
  },
  rtf: {
    server: 'RTF',
    mimeType: 'application/rtf',
    aliases: [],
    signature: { kind: 'prefix', text: '{\\rtf' },
    holds: 'a rich text document',
  },
  epub: {
    server: 'EPUB',
    mimeType: 'application/epub+zip',
    aliases: ['ebook'],
    signature: { kind: 'typed-zip', mimeType: 'application/epub+zip' },
    holds: 'an e-book',
  },
  csv: {
    server: 'CSV',
    mimeType: 'text/csv',
    aliases: [],
    signature: { kind: 'text' },
    holds: 'the Markdown table, as rows',
  },
  json: {
    server: 'JSON',
    mimeType: 'application/json',
    aliases: [],
    signature: { kind: 'text' },
    holds: 'the Markdown tables, as JSON',
  },
  html: {
    server: 'HTML',
    mimeType: 'text/html',
    aliases: ['htm', 'webpage'],
    signature: { kind: 'text' },
    holds: 'one web page',
  },
  md: {
    server: 'MD',
    mimeType: 'text/markdown',
    aliases: ['markdown'],
    signature: { kind: 'text' },
    holds: 'the Markdown as it is',
  },
  txt: {
    server: 'TXT',
    mimeType: 'text/plain',
    aliases: ['text', 'plain'],
    signature: { kind: 'text' },
    holds: 'plain text',
  },
  zip: {
    server: 'ZIP',
    mimeType: 'application/zip',
    aliases: ['archive'],
    signature: { kind: 'zip' },
    holds: 'the text, its code blocks and its tables, as separate files',
  },
};

/**
 * Files the server makes for a chat answer only, such as a picture of a chart. They can be opened
 * and saved here, but never asked for by the file tool. An STL model is text or binary, so only its
 * declared type is checked.
 */
export const CHAT_ONLY_FILE_FORMATS: Readonly<Record<string, ChatFileSpec>> = {
  png: {
    server: 'PNG',
    mimeType: 'image/png',
    signature: { kind: 'prefix', text: '\u0089PNG\r\n\u001A\n' },
  },
  svg: { server: 'SVG', mimeType: 'image/svg+xml', signature: { kind: 'text' } },
  ics: { server: 'ICS', mimeType: 'text/calendar', signature: { kind: 'text' } },
  vcf: { server: 'VCF', mimeType: 'text/vcard', signature: { kind: 'text' } },
  srt: { server: 'SRT', mimeType: 'application/x-subrip', signature: { kind: 'text' } },
  vtt: { server: 'VTT', mimeType: 'text/vtt', signature: { kind: 'text' } },
  ipynb: { server: 'IPYNB', mimeType: 'application/x-ipynb+json', signature: { kind: 'text' } },
  tex: { server: 'TEX', mimeType: 'application/x-tex', signature: { kind: 'text' } },
  stl: { server: 'STL', mimeType: 'model/stl', signature: { kind: 'prefix', text: '' } },
};

/** What the model is told; the editor translates its own from the same reasons. */
export const FILE_CREATION_PROBLEMS: Readonly<Record<FileCreationProblem, string>> = {
  'switched-off':
    'Creating files is off. The user turns it back on with the setting clawAI.tools.createFilesEnabled.',
  untrusted: 'The workspace is not trusted, so no file is created in it.',
  'unsafe-path': 'The path must be a plain file name or relative path inside the workspace.',
  'protected-path':
    'That path is protected: a file there could run code later or change what the agent may do. Choose another folder.',
  'unknown-format':
    'ClawAI cannot create that format. Use the formats operation to see which it can.',
  'format-mismatch': 'The file name ends in a different format than the one asked for.',
  'already-exists':
    'A file with that name already exists and is never overwritten. Choose another name.',
  'no-source': 'Give either text or sourcePath, not both and not neither.',
  'binary-source': 'The source is not text.',
  'empty-source': 'There is no text to put in the file.',
  'source-too-large': `The text is longer than the ${String(FILE_CREATION_MAX_SOURCE_CHARS)} characters ClawAI accepts. Split it.`,
  'secret-in-source':
    'A credential is still present after scrubbing, so nothing was sent. Remove it and try again.',
  'old-server':
    'This ClawAI server is too old to create files. Ask its administrator to update it.',
  busy: 'ClawAI is already creating as many files as it allows at once, or was asked too often. Wait a moment and try again.',
  refused: 'The ClawAI server did not accept this text for this format.',
  failed: 'The ClawAI server could not create the file.',
  'timed-out':
    'The file was not ready in time, so waiting stopped and nothing was written. It may still appear in your ClawAI files.',
  expired: 'The finished file had already expired on the server. Create it again.',
  'bad-file': 'What the server sent is not a valid file of that format, so nothing was written.',
  'file-too-large': 'The finished file is larger than the limit, so nothing was written.',
};
