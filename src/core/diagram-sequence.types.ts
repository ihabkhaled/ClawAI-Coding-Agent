export interface SequenceParticipant {
  readonly id: string;
  readonly lines: readonly string[];
}

export type SequenceHead = 'arrow' | 'cross' | 'none' | 'open';

export type SequenceEvent =
  | {
      readonly kind: 'message';
      readonly from: number;
      readonly to: number;
      readonly lines: readonly string[];
      readonly dashed: boolean;
      readonly head: SequenceHead;
    }
  | {
      readonly kind: 'note';
      readonly side: 'left' | 'over' | 'right';
      readonly first: number;
      readonly last: number;
      readonly lines: readonly string[];
    }
  | { readonly kind: 'frame-start' | 'frame-split'; readonly label: string }
  | { readonly kind: 'frame-end' };

export interface SequenceDiagram {
  readonly participants: readonly SequenceParticipant[];
  readonly events: readonly SequenceEvent[];
}
