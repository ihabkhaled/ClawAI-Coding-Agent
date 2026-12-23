import {
  CHANGE_CATEGORY_ORDER,
  CONFIG_FILE_PATTERN,
  CONFIG_NAMES,
  DOCS_FILE_PATTERN,
  GENERATED_FILE_PATTERN,
  GENERATED_FOLDERS,
  LOCK_FILES,
  TEST_CLASS_PATTERN,
  TEST_FILE_PATTERN,
  TEST_FOLDERS,
} from './change-order.constants';

import type { ChangeCategory, OrderableChange } from './change-order.types';

/** What kind of file a path is. The least interesting match wins, so a test's snapshot is generated. */
export function changeCategory(path: string): ChangeCategory {
  const segments = path.replaceAll('\\', '/').split('/');
  const name = segments.pop() ?? '';
  const lowerName = name.toLowerCase();
  const folders = segments.map((segment) => segment.toLowerCase());
  if (LOCK_FILES.has(lowerName)) return 'lock';
  if (
    GENERATED_FILE_PATTERN.test(lowerName) ||
    folders.some((folder) => GENERATED_FOLDERS.has(folder))
  ) {
    return 'generated';
  }
  if (
    TEST_FILE_PATTERN.test(lowerName) ||
    TEST_CLASS_PATTERN.test(name) ||
    folders.some((folder) => TEST_FOLDERS.has(folder))
  ) {
    return 'test';
  }
  if (CONFIG_NAMES.has(lowerName)) return 'config';
  if (DOCS_FILE_PATTERN.test(lowerName)) return 'docs';
  return CONFIG_FILE_PATTERN.test(lowerName) ? 'config' : 'source';
}

/** How many lines were added or removed, not counting lines that only moved. */
export function changedLineCount(before: string, after: string): number {
  const counts = new Map<string, number>();
  const add = (text: string, step: number): void => {
    if (text === '') return;
    for (const line of text.split(/\r?\n/u)) counts.set(line, (counts.get(line) ?? 0) + step);
  };
  add(before, -1);
  add(after, 1);
  let total = 0;
  for (const count of counts.values()) total += Math.abs(count);
  return total;
}

function comparePaths(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Key files first; inside one kind the larger change first, then by path so the order is stable. */
export function orderChanges<T extends OrderableChange>(changes: readonly T[]): T[] {
  return changes
    .map((change) => ({
      change,
      rank: CHANGE_CATEGORY_ORDER.indexOf(changeCategory(change.path)),
    }))
    .sort(
      (left, right) =>
        left.rank - right.rank ||
        right.change.weight - left.change.weight ||
        comparePaths(left.change.path, right.change.path),
    )
    .map(({ change }) => change);
}
