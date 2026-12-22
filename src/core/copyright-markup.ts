import { COPYRIGHT_HOLDER, COPYRIGHT_URL } from './copyright.constants';

/**
 * The copyright notice as a link, for every page the extension draws.
 *
 * `rightsReserved` is the translated "All rights reserved.", already escaped by
 * the caller. The holder's line reads left to right in every language.
 */
export function copyrightMarkup(rightsReserved: string): string {
  return `<a class="copyright-notice" href="${COPYRIGHT_URL}" target="_blank" rel="noopener noreferrer"><bdi dir="ltr">${COPYRIGHT_HOLDER}</bdi> ${rightsReserved}</a>`;
}
