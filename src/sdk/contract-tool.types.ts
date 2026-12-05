import type { HttpTool } from './http-tool.types';

/** One request taken from an OpenAPI or Postman file. */
export interface ContractOperation {
  readonly name: string;
  readonly method: string;
  /** Absolute, or a path to join to the base URL. */
  readonly target: string;
  /** Only `accept` and `content-type`: nothing from the file may carry a credential. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | undefined;
  /** Documented status codes or classes such as "2XX"; empty means any 2xx. */
  readonly statuses: readonly string[];
  /** Documented response content types. */
  readonly contentTypes: readonly string[];
  /** Top-level properties a successful JSON object response must have. */
  readonly requiredKeys: readonly string[];
  /** Why it cannot be sent, when it cannot. */
  readonly unresolved: string | undefined;
}

export interface ContractCollection {
  readonly format: 'openapi' | 'postman';
  readonly title: string;
  readonly baseUrl: string | undefined;
  readonly operations: readonly ContractOperation[];
  /** Operations in the file beyond the import cap. */
  readonly omitted: number;
  /** Path items or folders whose operations could not be read, so none of them is run. */
  readonly unread: readonly string[];
}

/** What the person is asked to approve before a method that changes data is sent. */
export interface ContractApprovalRequest {
  readonly method: string;
  readonly url: string;
  readonly bodyPreview: string | undefined;
}

export type ContractOutcome = 'passed' | 'failed' | 'skipped' | 'refused' | 'cancelled';

export interface ContractResult {
  readonly name: string;
  readonly method: string;
  /** Without query string or credentials. */
  readonly url: string;
  readonly outcome: ContractOutcome;
  readonly status?: number;
  readonly durationMs?: number;
  readonly problems: readonly string[];
}

export interface ContractReport {
  /** True only when every operation in the file was sent and matched. */
  readonly ok: boolean;
  /** The run was cancelled before it ended. */
  readonly cancelled: boolean;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly refused: number;
  /** Operations never reached: a limit, a cancellation, or a part of the file that was not read. */
  readonly notRun: number;
  /** The path items or folders that were not read; each counts once in `notRun`. */
  readonly unread: readonly string[];
  readonly results: readonly ContractResult[];
  readonly note: string;
}

export interface ContractRunOptions {
  /** Off unless the person switched contract checks on. */
  readonly enabled: boolean;
  /** The guarded HTTP tool: host allowlist, address checks, size caps. */
  readonly http: HttpTool;
  readonly baseUrl?: string | undefined;
  readonly maxRequests?: number | undefined;
  readonly totalTimeoutMs?: number | undefined;
  /** Absent: methods other than GET and HEAD are never sent. */
  readonly approve?: ((request: ContractApprovalRequest) => Promise<boolean>) | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly now?: (() => number) | undefined;
}

/** How many requests a run has left to send and by when; `sent` grows as the run proceeds. */
export interface ContractBudget {
  readonly limit: number;
  readonly deadline: number;
  readonly now: () => number;
  sent: number;
}

/** What one operation did: stop the run, or add a result and keep going. */
export type ContractStepOutcome =
  { readonly action: 'break' } | { readonly action: 'push'; readonly result: ContractResult };
