import { contextWindowMessage } from '../../core/context-meter-message';
import { CONTEXT_METER_EXTRA_ID } from '../../core/context-meter.constants';
import { renderContextMeterMarkup } from '../context-meter-markup';

import type { ChatExtra } from '../chat-extras.types';

/** How full the selected model's context window is, and what fills it. */
export const contextMeterExtra: ChatExtra = {
  id: CONTEXT_METER_EXTRA_ID,
  markup: renderContextMeterMarkup,
  payload: contextWindowMessage,
};
