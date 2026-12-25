/** The only class names a report may name: JavaScript's own and this extension's. Anything else is `Other`. */
export const DIAGNOSTIC_ERROR_CLASSES = [
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'URIError',
  'EvalError',
  'AggregateError',
  'AbortError',
  'TimeoutError',
  'BackendRequestError',
  'BackendSessionChangedError',
  'BackendSessionExpiredError',
  'ChatStreamError',
  'FileCreationError',
  'GitOperationError',
  'HttpTransportError',
  'JsonRpcRemoteError',
  'McpExchangeRefusedError',
  'McpUnauthorizedError',
  'MediaCreationError',
  'ResponseBodyLimitError',
  'RuntimeBudgetExhaustedError',
  'RuntimeHttpError',
  'RuntimeLimitReachedError',
  'RuntimeRateLimitedError',
  'RuntimeRunEndedError',
  'RuntimeStreamClosedError',
  'RuntimeStreamIdleError',
  'RuntimeStreamTransportError',
  'RuntimeStuckError',
  'RuntimeUnavailableError',
  'StreamClosedError',
  'ZeroRetentionRefusedError',
  'Other',
] as const;

/** Where in a run the failure happened. */
export const DIAGNOSTIC_RUN_STEPS = [
  'start',
  'stream',
  'tool-admission',
  'tool-run',
  'result-post',
  'finish',
] as const;

export const DIAGNOSTIC_MESSAGE_PATTERN = new RegExp(
  `^class=(?:${DIAGNOSTIC_ERROR_CLASSES.join('|')}) step=(?:${DIAGNOSTIC_RUN_STEPS.join('|')})$`,
  'u',
);

export const MAX_DIAGNOSTIC_FRAMES = 8;

/** A function name as it stands in our bundle: no space, path, bracket or dash fits. */
export const DIAGNOSTIC_FRAME_NAME_PATTERN = /^[A-Za-z_$][\w$.]{0,80}$/u;

/** Part of a name that looks like a generated value rather than an identifier somebody wrote. */
export const DIAGNOSTIC_RANDOM_PART_PATTERN = /\d{4}|^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{20,}$/u;

/** One sent line: `at <function> <line>:<column>`. */
export const DIAGNOSTIC_LOG_TAIL_PATTERN =
  /^at [A-Za-z_$][\w$.]{0,80} \d{1,7}:\d{1,7}(?:\nat [A-Za-z_$][\w$.]{0,80} \d{1,7}:\d{1,7}){0,7}$/u;

/** `at [async|new ]name (location:line:column)`; the location is compared, never sent. */
export const STACK_LINE_PATTERN =
  /^\s{1,8}at (?:async |new )?([^()\n]{1,200}) \(([^\n]{1,1000}):(\d{1,7}):(\d{1,7})\)$/u;

/** A frame's location, with or without a name, to learn where this code itself runs from. */
export const STACK_LOCATION_PATTERN = /(?:\(|at )([^()\n]{1,1000}):\d{1,7}:\d{1,7}\)?$/mu;
