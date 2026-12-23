export const CODE_MAP_MAX_QUESTION_CHARACTERS = 500;
export const CODE_MAP_MAX_ANSWER_CHARACTERS = 200_000;
export const CODE_MAP_MAX_STEPS = 24;
export const CODE_MAP_MAX_ARROWS = 60;
/** Files read for one map, and the words searched for in them. */
export const CODE_MAP_MAX_FILES = 12;
export const CODE_MAP_FALLBACK_FILES = 8;
export const CODE_MAP_MAX_WORDS = 12;
/** The file names the model chooses from. */
export const CODE_MAP_MAX_LISTED_FILES = 1_000;
export const CODE_MAP_MAX_LIST_CHARACTERS = 50_000;
/** Shared by the chosen files; with the instructions this stays under the model helper's limit. */
export const CODE_MAP_MAX_CODE_CHARACTERS = 80_000;
/** A quote this close to the named line may repeat elsewhere in the file. */
export const CODE_MAP_NEAR_LINES = 5;
