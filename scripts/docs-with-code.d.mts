export function docsProblem(commit: {
  files: readonly string[];
  message: string;
  author?: string;
}): string | undefined;
