import { CONNECTION_DEFAULT_MIGRATION_KEY } from '../core/connection-default-migration';

import { COMMAND_SANDBOX_OFFER_KEY } from './command-sandbox-offer.constants';

import type { CommandSandboxOfferPorts } from './command-sandbox-offer.types';

/**
 * Notes, during activation, whether this is a new installation.
 *
 * Every earlier activation leaves the connection migration's mark, and that mark
 * is written only after activation has returned, so its absence here means the
 * extension has never run on this computer. An existing user is settled as `done` and
 * sees nothing: the sandbox stays exactly as they had it.
 */
export async function rememberSandboxOffer(
  memory: CommandSandboxOfferPorts['memory'],
): Promise<void> {
  if (memory.get(COMMAND_SANDBOX_OFFER_KEY) !== undefined) return;
  const known = memory.get(CONNECTION_DEFAULT_MIGRATION_KEY) === true;
  await memory.update(COMMAND_SANDBOX_OFFER_KEY, known ? 'done' : 'pending');
}

/**
 * Offers the sandbox to a new user, once.
 *
 * It is settled before the question is shown, so closing the editor on it does
 * not bring it back. Windows has no sandbox of its own to offer, and a machine
 * where the sandbox does not work is not offered one.
 */
export async function offerCommandSandbox(ports: CommandSandboxOfferPorts): Promise<void> {
  if (ports.memory.get(COMMAND_SANDBOX_OFFER_KEY) !== 'pending' || !ports.trusted()) return;
  const offer =
    (ports.platform === 'linux' || ports.platform === 'darwin') &&
    !ports.modeChosen() &&
    (await ports.works());
  await ports.memory.update(COMMAND_SANDBOX_OFFER_KEY, 'done');
  if (offer && (await ports.ask())) await ports.turnOn();
}
