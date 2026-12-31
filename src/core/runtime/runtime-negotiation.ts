/** The optional run-start fields a server says it accepts; absent on an older one. */
export interface RuntimeStartFieldSupport {
  /** A chat question may ask for permission cards for changes in connected apps. */
  readonly approvalCards?: boolean | undefined;
  /** A read-only run marked as a chat question gets chat's connected apps, files and media. */
  readonly chatTurn?: boolean | undefined;
  readonly clientIntent?: boolean | undefined;
  /** A run start with no tools is taken when it is also read-only. */
  readonly emptyReadOnlyCatalog?: boolean | undefined;
  /** `prompt` takes as much text as an ordinary chat message. */
  readonly longPrompt?: boolean | undefined;
  /** The server reads pasted links and large attachments for a run that asks. */
  readonly outsideReading?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly research?: boolean | undefined;
  readonly routingMode?: boolean | undefined;
  readonly workspaceContext?: boolean | undefined;
}

export interface RuntimeProtocolWireDescriptor {
  readonly startFields?: RuntimeStartFieldSupport | undefined;
  readonly features: {
    readonly capabilityManifest: boolean;
    readonly orderedRunEvents: boolean;
    readonly toolExecution: boolean;
  };
  readonly limits: {
    readonly maxActiveRuns: number;
    readonly maxEventBytes: number;
  };
  readonly preferred: string;
  readonly transports: readonly string[];
  readonly versions: readonly string[];
}

export type RuntimeFallbackReason =
  | 'unsupported-version'
  | 'unsupported-transport'
  | 'missing-foundation-feature'
  | 'tool-execution-unavailable'
  | 'endpoint-unavailable'
  | 'malformed-descriptor';

export type RuntimeProtocolSelection =
  | {
      readonly descriptor: RuntimeProtocolWireDescriptor;
      readonly mode: 'runtime-v2';
      readonly version: '2.0';
    }
  | {
      readonly mode: 'legacy-v1';
      readonly reason: RuntimeFallbackReason;
      readonly version: '1.0';
    };

function fallback(reason: RuntimeFallbackReason): RuntimeProtocolSelection {
  return { mode: 'legacy-v1', reason, version: '1.0' };
}

export function selectRuntimeProtocol(
  descriptor: RuntimeProtocolWireDescriptor,
): RuntimeProtocolSelection {
  if (!descriptor.versions.includes('2.0')) {
    return fallback('unsupported-version');
  }
  if (!descriptor.transports.includes('sse')) {
    return fallback('unsupported-transport');
  }
  if (!descriptor.features.capabilityManifest || !descriptor.features.orderedRunEvents) {
    return fallback('missing-foundation-feature');
  }
  if (!descriptor.features.toolExecution) {
    return fallback('tool-execution-unavailable');
  }
  return { descriptor, mode: 'runtime-v2', version: '2.0' };
}

export function runtimeProtocolFallback(reason: RuntimeFallbackReason): RuntimeProtocolSelection {
  return fallback(reason);
}
