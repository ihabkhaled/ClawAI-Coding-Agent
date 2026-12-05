export type JsonRecord = Readonly<Record<string, unknown>>;

/** Caller-given values for parameters and collection variables. */
export type ContractVariables = Readonly<Record<string, string>>;

export interface ContractImportOptions {
  readonly variables?: ContractVariables | undefined;
  /** The caller gives the base URL, so hosts written in a Postman file are not used. */
  readonly rebase?: boolean | undefined;
}

export interface OpenApiContext {
  readonly root: JsonRecord;
  readonly variables: ContractVariables;
}
