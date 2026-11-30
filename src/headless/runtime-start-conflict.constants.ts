/** How a server says it already holds this start: the script's own word, or the API's code. */
export const START_REPLAY_CONFLICT_PATTERN = /START_REPLAY_CONFLICT|RUNTIME_REPLAY_CONFLICT/u;

export const START_REPLAY_CONFLICT_MESSAGE =
  'START_REPLAY_CONFLICT: the server had already received this start and would not accept it again, so a run may already exist on this thread. Nothing was repeated; check the thread before running the task again.';
