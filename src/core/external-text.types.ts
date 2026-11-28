export interface NeutralizedText {
  readonly text: string;
  /** Characters taken out. */
  readonly removed: number;
}

export interface NeutralizedComments extends NeutralizedText {
  readonly comments: number;
}

export interface HiddenContentCount {
  characters: number;
  comments: number;
}

export interface NeutralizeContext {
  readonly count: HiddenContentCount;
  readonly stripsComments: boolean;
}
