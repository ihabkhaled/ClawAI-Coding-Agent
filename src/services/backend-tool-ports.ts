import { backendAppConsents } from './backend-app-consents';
import { backendArtifactPublisher } from './backend-artifact-publisher';
import { backendFileCreation } from './backend-file-creation';
import { backendMediaCreation } from './backend-media-creation';
import { backendOutsideAnswers } from './backend-outside-answers';
import { backendPdfText } from './backend-pdf-text';
import { backendRemoteJobs } from './backend-remote-jobs';
import { backendWebResearch } from './backend-web-research';

import type { ArtifactPublisherPort } from '../backend/artifact-client';
import type { BackendClient } from '../backend/backend-client';
import type { FileCreationPort } from '../backend/file-creation-client.types';
import type { MediaCreationPort } from '../backend/media-creation-client.types';
import type { PdfTextPort } from '../backend/pdf-text-client';
import type { RemoteJobPort } from '../backend/remote-job.types';
import type { WebResearchPort } from '../backend/research-client';
import type { ReadOutsideHistory } from '../core/outside-answer.types';
import type { AppApprovalPorts } from './runtime-app-approvals.types';

/** The tool ports that talk to the backend on the agent's behalf. */
export interface BackendToolPorts {
  readonly research: WebResearchPort;
  readonly pdfText: PdfTextPort;
  readonly artifacts: ArtifactPublisherPort;
  /** Remote jobs on paired devices (F029). */
  readonly remoteJobs: RemoteJobPort;
  /** Images, audio and video made on the user's plan. */
  readonly media: MediaCreationPort;
  /** Finished documents made from text by the server. */
  readonly fileCreation: FileCreationPort;
  /** The server's permission questions for changes in connected apps. */
  readonly appConsents: Pick<AppApprovalPorts, 'decide' | 'pending'>;
  /** Whether a conversation's answers were built from outside text. */
  readonly outsideAnswers: ReadOutsideHistory;
}

/**
 * Every backend-bound tool port, built in one place.
 *
 * Grouped out of the runtime studio, which is a composition root held to a
 * 500-line ceiling: each port used to cost it an import, a field and a
 * constructor line, and the PDF reader is what finally tipped it over. Each
 * port still reads the backend through the getter, so signing in again
 * reaches every one of them.
 */
export function backendToolPorts(backend: () => BackendClient): BackendToolPorts {
  return {
    research: backendWebResearch(backend),
    pdfText: backendPdfText(backend),
    artifacts: backendArtifactPublisher(backend),
    remoteJobs: backendRemoteJobs(backend),
    media: backendMediaCreation(backend),
    fileCreation: backendFileCreation(backend),
    appConsents: backendAppConsents(backend),
    outsideAnswers: backendOutsideAnswers(backend),
  };
}
