import {
  RUNTIME_MODEL_PREVIEW_EVENT,
  RUNTIME_PREVIEW_MAX_CHARACTERS,
} from '../core/runtime/runtime-answer-preview.constants';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';

/**
 * The answer the model is still writing, shown until the real one arrives. It is display only: it is never added to
 * the answer, the result, the history or a log.
 */
export class RuntimeAnswerPreview {
  private turnId = '';
  private text = '';
  private shown = false;

  constructor(private readonly post: (text: string) => void) {}

  /** True when the event was a preview event, whether or not it changed anything. */
  take(event: RuntimeEvent): boolean {
    if (event.type !== RUNTIME_MODEL_PREVIEW_EVENT) return false;
    const { turnId, text, hidden } = event.payload;
    if (typeof turnId !== 'string' || typeof text !== 'string') return true;
    if (hidden === true) {
      this.clear();
      return true;
    }
    if (turnId !== this.turnId) {
      this.turnId = turnId;
      this.text = '';
    }
    this.text = `${this.text}${text}`.slice(0, RUNTIME_PREVIEW_MAX_CHARACTERS);
    if (this.text === '') return true;
    this.shown = true;
    this.post(this.text);
    return true;
  }

  /** Takes the preview off the screen: the answer, a tool call or the end of the run replaces it. */
  clear(): void {
    this.text = '';
    if (!this.shown) return;
    this.shown = false;
    this.post('');
  }
}
