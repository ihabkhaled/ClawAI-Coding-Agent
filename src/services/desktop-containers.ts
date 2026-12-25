import { DESKTOP_IMAGE } from '../core/desktop-image.constants';
import { openDesktopDriver } from '../infrastructure/desktop-driver-channel';

import { ContainerEngineService } from './container-engine-service';

import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { DesktopContainerPort } from './desktop-screen.types';

interface DesktopContainerOptions {
  readonly files: VscodeFileTransactionAdapter;
  readonly accountId: () => string;
  readonly workspaceId: () => string;
  /** Where the engine's command runs: the extension's own folder, never the workspace. */
  readonly cwd: string;
}

/** The desktop's container lifecycle, on the engine service every other container goes through. */
export function desktopContainers(options: DesktopContainerOptions): DesktopContainerPort {
  const engine = (runId: string, ownerId: string, workspaceId: string): ContainerEngineService =>
    new ContainerEngineService(
      options.files,
      () => ownerId,
      () => runId,
      () => workspaceId,
    );
  const current = (runId: string): ContainerEngineService =>
    engine(runId, options.accountId(), options.workspaceId());
  return {
    imageId: (image, signal) => {
      const engine = current('desktop-image');
      return image === DESKTOP_IMAGE.reference && image !== ''
        ? engine.publishedImageId(image, options.cwd, signal)
        : engine.localImageId(image, options.cwd, signal);
    },
    start: (sessionId, imageId, signal) =>
      current(sessionId).runDesktop(`clawai-desktop-${sessionId}`, imageId, options.cwd, signal),
    connect: (container) => openDesktopDriver(container, options.cwd),
    // By the receipt, not by who is signed in now: signing out must still remove the container.
    discard: (container) =>
      engine(container.runId, container.ownerId, container.workspaceId).removeDesktop(
        container,
        options.cwd,
      ),
  };
}
