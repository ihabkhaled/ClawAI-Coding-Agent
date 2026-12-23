export type MediaKind = 'image' | 'video' | 'audio';

export type MediaShape = 'square' | 'portrait' | 'landscape';

/** What an audio model makes: a read-out of the text, or a short piece of music. */
export type MediaAudioStyle = 'speech' | 'music';

/** The part of a catalogue row this feature reads; both catalogue clients satisfy it. */
export interface MediaCatalogRow {
  readonly provider: string;
  readonly modelKey: string;
  readonly displayName?: string | undefined;
  readonly lifecycle?: string | undefined;
}

export interface MediaModel {
  /** `PROVIDER/model`, the exact text a call names it by. */
  readonly id: string;
  readonly kind: MediaKind;
  readonly provider: string;
  readonly model: string;
  readonly displayName: string;
  readonly audioStyle?: MediaAudioStyle;
}

export interface MediaCreationRequest {
  readonly model: MediaModel;
  readonly prompt: string;
  /** Video only, 4 to 8. */
  readonly seconds?: number | undefined;
  /** Images and videos; a wish in the prompt, so the result reports what was really made. */
  readonly shape?: MediaShape | undefined;
}

/** One tool call or command, checked against the limits but not yet against the catalogue. */
export interface MediaCreationInput {
  readonly model: string;
  readonly prompt: string;
  readonly path: string;
  readonly seconds?: number | undefined;
  readonly shape?: MediaShape | undefined;
}

/** What the stored answer to the request says: a generation to follow, or why there is none. */
export type MediaReply =
  | { readonly started: true; readonly generationId: string }
  | {
      readonly started: false;
      readonly code: MediaProblemCode;
      readonly text: string;
      readonly serverCode?: string;
    };

export type MediaRowState = 'working' | 'completed' | 'failed' | 'timed-out' | 'cancelled';

/** One generation row, reduced to what is needed to finish or explain it. */
export interface MediaRow {
  readonly state: MediaRowState;
  readonly model: string | undefined;
  readonly provider: string | undefined;
  readonly errorCode: string | undefined;
  readonly errorMessage: string | undefined;
  /** The server file to download, present on a completed row. */
  readonly fileId: string | undefined;
  readonly width: number | undefined;
  readonly height: number | undefined;
  readonly seconds: number | undefined;
  readonly aspectRatio: string | undefined;
}

export interface MediaFileType {
  readonly kind: MediaKind;
  readonly mimeType: string;
  /** Names this content may carry; the first is used when the asked-for one is wrong. */
  readonly extensions: readonly string[];
}

export interface CreatedMedia {
  readonly bytes: Uint8Array;
  readonly type: MediaFileType;
  readonly row: MediaRow;
}

export type MediaProblemCode =
  /** The server's safety filter said no. */
  | 'REFUSED'
  /** The plan or its allowance does not cover it. */
  | 'PLAN'
  /** The server answered, but made nothing of this kind. */
  | 'NOT_MADE'
  | 'FAILED'
  | 'TIMED_OUT'
  | 'CANCELLED'
  /** What came back is not a file of this kind, or is too large. */
  | 'BAD_FILE'
  | 'ZERO_RETENTION'
  | 'SIGNED_OUT'
  /** It was made and is in the account, but this side could not fetch or save it. */
  | 'SAVE_FAILED';
