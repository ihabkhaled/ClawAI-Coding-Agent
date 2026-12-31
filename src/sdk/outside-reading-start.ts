import { outsideReadingField } from '../core/outside-reading';
import { RUNTIME_START_CLIENT_INTENT_CHARACTERS } from '../core/runtime/runtime-chat-route.constants';
import { webText } from '../core/web-text';

import type { RuntimeTransportPort } from './agent-sdk.types';
import type { AgentConfig } from './create-agent.types';
import type { OutsideReadingStart } from './outside-reading-start.types';

const START_FIELDS_PATH = '/agent/runtime/protocol?include=start-fields';

/**
 * The start fields that let the server read a link the person typed, or
 * undefined. `typed` is given only for a run that cannot write, and only the
 * person's own words: never piped text, instructions or a helper's task. The
 * server must name every field first, because it refuses an unknown one.
 */
export async function outsideReadingStart(
  transport: RuntimeTransportPort,
  token: string,
  typed: string | undefined,
): Promise<OutsideReadingStart | undefined> {
  const asked = outsideReadingField({
    typed: typed ?? '',
    attachments: undefined,
    writes: false,
    permissionMode: undefined,
  });
  if (typed === undefined || asked.outsideReading !== true) return undefined;
  if (transport.accountRead === undefined) return undefined;
  try {
    const answer = await transport.accountRead(token, START_FIELDS_PATH);
    const fields = (answer as { startFields?: Record<string, unknown> }).startFields ?? {};
    const offered = ['outsideReading', 'readOnly', 'clientIntent'].every(
      (name) => fields[name] === true,
    );
    return offered
      ? {
          outsideReading: true,
          readOnly: true,
          clientIntent: typed.slice(0, RUNTIME_START_CLIENT_INTENT_CHARACTERS),
        }
      : undefined;
  } catch {
    // A server that cannot be asked reads nothing, as before.
    return undefined;
  }
}

/**
 * What `runAgent` is told for one run: the typed words only in `plan` mode, which
 * changes nothing, and how to mark the conversation before such a run starts.
 */
export function outsideReadingOptions(
  config: Pick<AgentConfig, 'permissionMode' | 'outsideText'>,
  typedWords: string | undefined,
): {
  readonly typedWords: string | undefined;
  readonly onOutsideReading: (threadId: string) => void;
} {
  return {
    typedWords: config.permissionMode === 'plan' ? typedWords : undefined,
    onOutsideReading: (threadId) => {
      config.outsideText?.mark();
      webText.mark(threadId);
    },
  };
}

/** A read-only start is refused any tool that declares a class that changes something. */
export function declaredAsReads(definitions: readonly unknown[]): readonly unknown[] {
  return definitions.map((definition) => ({
    ...(definition as Record<string, unknown>),
    riskClasses: ['inspect'],
  }));
}
