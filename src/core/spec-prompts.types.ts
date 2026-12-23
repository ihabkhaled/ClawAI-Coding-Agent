import type { SpecStep, SpecTexts } from './spec-document.types';
import type { SpecTask } from './spec-tasks.types';

/** Where a spec starts: the user's own words, or an issue somebody else wrote. */
export interface SpecSource {
  readonly kind: 'idea' | 'issue';
  readonly text: string;
}

export interface SpecStepPromptInput {
  readonly step: SpecStep;
  /** The files as they are now. The ones before `step` are approved. */
  readonly texts: SpecTexts;
  /** Given for the first file only; later files start from the approved ones. */
  readonly source?: SpecSource | undefined;
  /** What the user wants changed in the present file, in their words. */
  readonly change?: string | undefined;
  /** An unguessable word: quoted text must not be able to close its own block. */
  readonly boundary: string;
}

export interface SpecTaskPromptInput {
  readonly name: string;
  readonly texts: SpecTexts;
  readonly task: SpecTask;
  /** What the check printed the last time it did not pass. */
  readonly failure?: string | undefined;
  readonly boundary: string;
}
