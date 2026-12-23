export const BUNDLE_SIZE_CEILINGS: Readonly<Record<string, number>>;

export interface BundleOverrun {
  readonly file: string;
  readonly bytes: number;
  readonly ceiling: number;
}

export function bundlesOverCeiling(
  root: string,
  ceilings?: Readonly<Record<string, number>>,
  sizeOf?: (path: string) => number | undefined,
): BundleOverrun[];

export function describeOverrun(overrun: BundleOverrun): string;
