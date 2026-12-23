/**
 * The most characters each built-in tool definition may cost, serialized as the
 * run start sends it. The model pays for every definition on EVERY turn, so a
 * definition that grows must say so here, in the same change, and justify it.
 *
 * Set from the measured sizes after the slimming pass (about 25% under
 * the 1.97.0 sizes for the nine newer tools, about 25% for the older four), rounded
 * up to the next 25. `http.request` also lists the allowed hosts, so it has room for a few.
 * `npm run tools:size` prints the current numbers.
 *
 * 1.106.0: `workspace.git` grew by about 200 characters (and the catalogs with it)
 * for merge, rebase, stash and tag, which agents need to finish a branch without
 * a shell. The catalogs stay under 80% of their 1.97.0 baselines.
 *
 * 1.143.0: `workspace.file` grew for an atomic multi-edit batch (`edits`, so several
 * pairs apply or none do) and `search`'s `exclude`/`multiline`; `workspace.command`
 * grew for `list`, which recovers a lost background `processId`. Both descriptions
 * were re-slimmed first (see the git history of this file for the denser wording);
 * the remainder is real, reviewed growth. `CATALOG_CHAR_BASELINE` moved with it —
 * see that constant's own comment for the 1.97.0 numbers it replaced.
 */
export const TOOL_CHAR_BUDGETS: Readonly<Record<string, number>> = {
  'workspace.file': 2325,
  'workspace.command': 1325,
  'workspace.git': 1550,
  'workspace.notes': 925,
  'task.plan': 1000,
  'code.gates': 1100,
  'workspace.shell': 1100,
  'http.request': 1500,
  'process.watch': 1050,
  'knowledge.context': 950,
  'browser.page': 1350,
  'vision.describe': 775,
  'agent.team': 2050,
  'runtime.tool_search': 500,
  'workspace.create-media': 1600,
};

/** The most characters a whole catalog may cost, per scenario label (see `catalogScenarios`). */
export const CATALOG_CHAR_BUDGETS: Readonly<Record<string, number>> = {
  'default (read,git)': 4600,
  'default + command': 8050,
  'every category': 16_625,
  'every category, profile minimal': 5025,
  'every category, profile dev': 8250,
  'every category, deferred stubs': 10_800,
};

/**
 * The catalog sizes the budgets above are kept under 80% of, so a report can say
 * how far it has come. Originally the 1.97.0 sizes (`default (read,git)`: 5274,
 * `default + command`: 9723, `every category`: 21396) from before that version's
 * slimming pass.
 *
 * 1.143.0: `default (read,git)` and `default + command` moved to 5800 and 10100 —
 * the 1.97.0 numbers left no room for `workspace.file`'s atomic multi-edit and
 * `search` `exclude`/`multiline`, or `workspace.command`'s `list` (see
 * `TOOL_CHAR_BUDGETS`'s comment). `every category` did not move: it still clears
 * 80% of its 1.97.0 size without help.
 */
export const CATALOG_CHAR_BASELINE: Readonly<Record<string, number>> = {
  'default (read,git)': 5800,
  'default + command': 10_100,
  'every category': 21_396,
};

/** The 1.97.0 size of each tool definition (every category granted), before the slimming pass. */
export const TOOL_CHAR_BASELINE: Readonly<Record<string, number>> = {
  'workspace.file': 2627,
  'workspace.command': 1899,
  'workspace.git': 1549,
  'workspace.notes': 1196,
  'task.plan': 1035,
  'code.gates': 1337,
  'workspace.shell': 1277,
  'http.request': 1652,
  'process.watch': 1210,
  'knowledge.context': 1472,
  'browser.page': 1933,
  'vision.describe': 1076,
  'agent.team': 3119,
};

/** The nine tools added in 1.96.0; the slimming target for them is 25%, for the older four 10%. */
export const NEWER_TOOLS: readonly string[] = [
  'task.plan',
  'code.gates',
  'workspace.shell',
  'http.request',
  'process.watch',
  'knowledge.context',
  'browser.page',
  'vision.describe',
  'agent.team',
];
