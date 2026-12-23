/** globalState: `pending` until the offer was made, then `done`. Never asked again after that. */
export const COMMAND_SANDBOX_OFFER_KEY = 'clawAI.commandSandbox.offer.v1';

/** Long enough that the offer does not land on top of sign-in and startup messages. */
export const COMMAND_SANDBOX_OFFER_DELAY_MS = 20_000;
