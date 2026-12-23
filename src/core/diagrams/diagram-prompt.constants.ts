export const DIAGRAM_DATA_OPEN = '<untrusted-project-data>';
export const DIAGRAM_DATA_CLOSE = '</untrusted-project-data>';

/** Files looked at for a folder. More makes a picture nobody can read. */
export const DIAGRAM_FOLDER_MAX_FILES = 80;
/** Candidates listed before exclusions are applied. */
export const DIAGRAM_FOLDER_MAX_CANDIDATES = 400;
export const DIAGRAM_MAX_IMPORT_LINES = 25;
export const DIAGRAM_MAX_IMPORT_LINE_CHARACTERS = 200;
/** The project text one question may carry, before it is written as JSON. */
export const DIAGRAM_MAX_SUBJECT_CHARACTERS = 60_000;
/** A larger file is not read at all. */
export const DIAGRAM_MAX_FILE_BYTES = 1_000_000;
/** What the model is asked to stay under, so the picture can be read. */
export const DIAGRAM_ASKED_NODES = 30;
