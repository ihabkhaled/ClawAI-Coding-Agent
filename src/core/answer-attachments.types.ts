export type AnswerFileKind = 'audio' | 'file' | 'image' | 'video';

export interface AnswerSource {
  /** The number the answer cites, as in `[2]`. */
  readonly index: number;
  readonly title: string;
  readonly url: string;
  readonly host: string;
}

export interface AnswerFile {
  readonly kind: AnswerFileKind;
  /** The server job that made it. */
  readonly id: string;
}

export interface AnswerAttachments {
  readonly messageId: string;
  readonly sources: readonly AnswerSource[];
  readonly files: readonly AnswerFile[];
}
