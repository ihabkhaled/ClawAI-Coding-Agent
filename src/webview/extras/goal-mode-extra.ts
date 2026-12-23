import { renderGoalModeMarkup } from '../goal-mode-markup';

import type { ChatExtra } from '../chat-extras.types';

export const goalModeExtra: ChatExtra = { id: 'goal-mode', markup: renderGoalModeMarkup };
