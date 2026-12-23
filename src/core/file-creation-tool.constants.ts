import {
  FILE_CREATION_FORMATS,
  FILE_CREATION_MAX_PATH_CHARS,
  FILE_CREATION_MAX_SOURCE_CHARS,
  FILE_CREATION_MAX_TITLE_CHARS,
} from './file-creation.constants';
import { MAX_RUNTIME_JSON_STRING_LENGTH } from './runtime/runtime-json-value';

/** What the model is told, the same in the editor and on the command line. */
export const FILE_CREATION_TOOL_DESCRIPTION =
  'Create a real document in the workspace from Markdown text: ' +
  `${Object.keys(FILE_CREATION_FORMATS).join(', ')}. formats lists them and what each holds. ` +
  'create {path, format?, title?, and either text or sourcePath}: the ClawAI server lays the text ' +
  'out and the finished file is written at path. Headings, lists, tables and code blocks become ' +
  'their real counterparts; csv and xlsx take tables. For more than ' +
  `${String(MAX_RUNTIME_JSON_STRING_LENGTH)} characters write a Markdown file first and give ` +
  `sourcePath (at most ${String(FILE_CREATION_MAX_SOURCE_CHARS)}). Never overwrites: pick a free ` +
  'name. Always asked about, and the server keeps the text in the user file history. For plain ' +
  'source files use the ordinary file tool instead.';

/** The arguments both hosts share; the editor adds `rootKey`. */
export const FILE_CREATION_TOOL_PROPERTIES = {
  path: {
    type: 'string',
    maxLength: FILE_CREATION_MAX_PATH_CHARS,
    description: 'Where to write it, relative to the workspace, such as docs/report.pdf.',
  },
  format: {
    type: 'string',
    enum: Object.keys(FILE_CREATION_FORMATS),
    description: 'Taken from the file name when left out.',
  },
  title: { type: 'string', maxLength: FILE_CREATION_MAX_TITLE_CHARS },
  text: { type: 'string', maxLength: MAX_RUNTIME_JSON_STRING_LENGTH },
  sourcePath: {
    type: 'string',
    maxLength: FILE_CREATION_MAX_PATH_CHARS,
    description: 'A text file in the workspace to use instead of text.',
  },
};
