import { CHAT_NAVIGATION_EXTRA_ID } from '../../core/chat-navigation.constants';
import { renderChatNavigationMarkup } from '../chat-navigation-markup';

import type { ChatExtra } from '../chat-extras.types';

/** Find, pin, quote, code block buttons and bookmarks; the host side is `chat-navigation-feature`. */
export const chatNavigationExtra: ChatExtra = {
  id: CHAT_NAVIGATION_EXTRA_ID,
  markup: renderChatNavigationMarkup,
};
