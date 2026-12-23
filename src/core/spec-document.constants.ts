/** The three files of a spec, in the order they are written and approved. */
export const SPEC_STEPS = ['requirements', 'design', 'tasks'] as const;

export const SPECS_DIRECTORY = '.clawai/specs';

/**
 * The longest one file may be. A request can carry four of them (the approved
 * files and the one being rewritten), and the backend takes 100,000 characters.
 */
export const SPEC_FILE_MAX_CHARACTERS = 20_000;

/** The idea typed by the user, or the note that asks for a change. */
export const SPEC_REQUEST_MAX_CHARACTERS = 8_000;

export const SPEC_NAME_MAX_CHARACTERS = 48;
export const SPEC_NAME_FALLBACK = 'spec';
