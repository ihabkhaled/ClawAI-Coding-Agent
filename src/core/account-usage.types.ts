/** What the credit line says, in the web billing page's order of precedence. */
export type CreditSummary =
  | { readonly kind: 'admin' }
  | { readonly kind: 'unmetered' }
  | { readonly kind: 'none' }
  | {
      readonly kind: 'balance';
      readonly availableMicroUsd: number;
      /** What this month's included credit has spent. */
      readonly usedMicroUsd: number;
      readonly grantMicroUsd: number;
    };

/** The wallet fields the summary reads. */
export interface CreditFigures {
  readonly adminBypass: boolean;
  readonly meteringEnabled: boolean;
  readonly periodGrantMicroUsd: number;
  readonly grantMicroUsd: number;
  readonly purchasedMicroUsd: number;
  readonly availableMicroUsd: number;
}
