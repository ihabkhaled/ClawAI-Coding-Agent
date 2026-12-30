// The web app's rules for "which way does this block of text read?", copied because the extension
// builds alone (`apps/claw-frontend/src/constants/text-direction.constants.ts`). `dir="auto"` only
// looks at the first strong letter, so an Arabic sentence that opens with a brand name ("Epic …")
// is laid out left to right. Change both sides together; the tests hold the same sentences.

/** Every letter in any script. Digits, punctuation and marks are not strong. */
export const STRONG_LETTER_PATTERN = /\p{L}/gu;

/** Right-to-left scripts. Only ever tested against one character already known to be a letter. */
export const RTL_CHARACTER_PATTERN =
  /[\p{Script_Extensions=Arabic}\p{Script_Extensions=Hebrew}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}\p{Script_Extensions=Samaritan}\p{Script_Extensions=Mandaic}\p{Script_Extensions=Adlam}\p{Script_Extensions=Hanifi_Rohingya}]/u;

/** At or above this share of RTL letters a block reads right to left. */
export const RTL_LETTER_SHARE_THRESHOLD = 0.3;

/** Text that must not vote: inline code written with backticks, and bare URLs. */
export const DIRECTION_IGNORED_TEXT_PATTERN = /`[^`\n]*`|(?:https?:\/\/|www\.)[!-~]+/g;
