export declare const CASE_COUNT: number;
export declare function casesInTitle(title: string): number[];
export declare function resultsFromReports(
  vitestReport: unknown,
  editorReport: unknown,
): Record<string, 'PASS' | 'FAIL' | 'NOT RUN'>;
export declare function reportProblems(vitestReport: unknown, editorReport: unknown): string[];
export declare function defaultIsOn(sources: {
  readonly constants: string;
  readonly feature: string;
  readonly manifest: unknown;
}): boolean;
export declare function gateProblems(input: {
  readonly defaultOn: boolean;
  readonly version: string;
  readonly commit?: string;
  readonly results: unknown;
}): string[];
