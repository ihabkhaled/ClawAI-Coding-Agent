import type { DiagramShape } from './diagram.types';

/** The page sends `index` back; the host looks the place up. The page never holds an address. */
export interface CodePageLink {
  readonly index: number;
  /** Shown as `src/a.ts:12`. */
  readonly label: string;
}

export interface CodePageItem {
  readonly text: string;
  readonly detail?: string;
  /** Shown as a badge, for a claim without a checked place. */
  readonly mark?: string;
  readonly links: readonly CodePageLink[];
}

export interface CodePageSection {
  readonly heading: string;
  readonly ordered: boolean;
  readonly items: readonly CodePageItem[];
}

export interface CodePageBox {
  readonly index: number;
  readonly name: string;
  readonly shapes: readonly DiagramShape[];
}

export interface CodePagePicture {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Lines and their labels, drawn under the boxes. */
  readonly shapes: readonly DiagramShape[];
  readonly boxes: readonly CodePageBox[];
}

export interface CodePage {
  readonly title: string;
  readonly notes: readonly string[];
  /** Button names; the page sends the position back. */
  readonly actions: readonly string[];
  readonly picture?: CodePagePicture;
  readonly sections: readonly CodePageSection[];
}

export interface CodePageShell {
  readonly nonce: string;
  readonly title: string;
  readonly language: string;
  readonly rightsReserved: string;
}
