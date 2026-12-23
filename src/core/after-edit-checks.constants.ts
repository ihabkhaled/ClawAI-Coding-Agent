// invariant(safety): the owner's fixed limit; past it the agent stops repairing and says so.
export const MAX_REPAIR_ROUNDS = 3;

// invariant(memory): runs whose before-state is kept; an older run starts over.
export const MAX_TRACKED_RUNS = 20;

// invariant(memory): files checked after one edit.
export const MAX_CHECKED_FILES = 20;

// invariant(context): what one edit may add to the conversation.
export const MAX_REPORTED_PROBLEMS = 20;
export const MAX_PROBLEM_MESSAGE_CHARACTERS = 300;

export const FORMATTED_NOTE =
  "The user's formatter changed these files after your edit. Read them again before you patch them.";
