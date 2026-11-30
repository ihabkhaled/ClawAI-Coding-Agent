import { isBackendSessionBoundaryError } from './backend-errors';
import { CREDIT_WALLET_PATH } from './credit-wallet-client.constants';
import { creditWalletSchema } from './credit-wallet-client.schema';

import type { CreditWallet } from './credit-wallet.types';
import type { Requester } from './model-catalog-client';

/**
 * The wallet the web billing page shows. Fails open: an older server, a role
 * without credit or an unreadable answer shows no credit rather than breaking
 * the account refresh. Only a session that is over is passed on.
 */
export async function fetchCreditWallet(get: Requester): Promise<CreditWallet | undefined> {
  try {
    return await get(CREDIT_WALLET_PATH, creditWalletSchema);
  } catch (error: unknown) {
    if (isBackendSessionBoundaryError(error)) throw error;
    return undefined;
  }
}
