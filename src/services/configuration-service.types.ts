/** Editor-private, per-workspace storage (`ExtensionContext.workspaceState`). */
export interface PermissionChoiceStore {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}
