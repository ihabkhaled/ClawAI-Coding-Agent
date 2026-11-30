import type { creditWalletSchema } from './credit-wallet-client.schema';
import type { z } from 'zod';

/** `GET /credit/me`: the caller's own pay-as-you-go wallet and free allowance. */
export type CreditWallet = z.infer<typeof creditWalletSchema>;
