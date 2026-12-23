import { INTERVIEW_COMMAND } from './interview-command.constants';

import type { SkillDefinition } from './skill-definition.types';

/**
 * The everyday commands the agent ships, written for both the panel and the
 * command line. They name no tool that only one of the two has.
 *
 * The descriptions are the l10n keys: `services/built-in-skill-l10n.ts` repeats
 * each one as a literal, and a test holds the two together.
 */
const FOCUS = 'What the user added (may be empty): $ARGUMENTS';

const EVIDENCE =
  'Say only what you saw. Quote the command and its result, and name what you did not check.';

function skill(
  name: string,
  description: string,
  argumentHint: string,
  body: readonly string[],
): SkillDefinition {
  return { name, description, argumentHint, body: [...body, '', FOCUS].join('\n') };
}

const VERIFY = skill(
  'verify',
  'Check that the current change really works, without editing it',
  '[what to check]',
  [
    'Prove whether the pending change in this workspace works. Do not edit any file.',
    '',
    '1. Read the change with git diff, staged and unstaged, and state in one sentence what it should do.',
    '2. Find how this project is checked: its scripts, its test runner and its guide files.',
    '3. Run the narrowest checks that cover the changed code: the type check, the linter and the related tests.',
    '4. Where it is practical, use the change the way a user would and look at the real result.',
    '5. Try one input that should fail, and confirm that it fails cleanly.',
    '6. Answer with a verdict (works, does not work, or not proven) and then one line per check.',
    '',
    EVIDENCE,
  ],
);

const SIMPLIFY = skill(
  'simplify',
  'Make the changed code simpler without changing what it does',
  '[path]',
  [
    'Simplify the code changed in this workspace. Its behaviour must stay exactly the same.',
    '',
    '1. Read the change with git diff. If there is none, work only on the path the user named; without one, ask for it.',
    '2. Look for duplicated logic, a helper the project already has, dead code, needless layers, unclear names and work done twice.',
    '3. Make only the edits that leave less to read. Keep public names, messages and formats as they are.',
    '4. Leave code outside the change alone. If something there needs work, mention it and do not touch it.',
    '5. Run the related tests before and after. Take back an edit that breaks one.',
    '6. Finish with one line per simplification, or say that nothing was worth changing.',
  ],
);

const EXPLAIN_CHANGES = skill(
  'explain-changes',
  'Explain the current change in plain words, without editing it',
  '[branch, commit or path]',
  [
    'Explain a change to someone who did not write it. Do not edit any file.',
    '',
    '1. Read the change the user named. Without one, read the uncommitted change; if that is empty, the last commit.',
    '2. Start with two or three sentences: what is different for a user, and why it was probably done.',
    '3. Then go through it by purpose and not file by file, naming the main file and line for each part.',
    '4. List what a reviewer should look at closely: risky lines, changed defaults, missing tests.',
    '5. Mark a guess about intent as a guess.',
  ],
);

const INIT = skill(
  'init',
  'Write a short guide to this project that agents read first',
  '[anything to stress]',
  [
    'Write or refresh the guide that a coding agent reads before it works in this project.',
    '',
    '1. Look for a guide at the workspace root: AGENTS.md, CLAUDE.md or a similar file. Improve the one that exists; otherwise create AGENTS.md.',
    '2. Learn the project from its manifest files, scripts, folder layout, CI files and a few typical source files and tests.',
    '3. Write down only what cannot be guessed: how to install, run, check and test (one test too), where things live, the conventions the code really follows, and known traps.',
    '4. Confirm that every command you write exists in the project. Never invent one.',
    '5. Keep what people wrote unless it is wrong now, and say which lines you corrected.',
    '6. Keep it under about 100 lines. Never put a password, token or private address in it.',
  ],
);

const INTERVIEW = skill(
  INTERVIEW_COMMAND,
  'Answer a few questions first, then agree on the request before any edit',
  '<what you want>',
  [
    'Interview the user about the request below before any work starts. Do not edit files or run anything that changes the project.',
    '',
    '1. Read the code the request touches first. Never ask what the code, the project guide or the request already answers.',
    '2. Ask one question at a time with the runtime.ask tool, two to four real options each, the best one first with its reason. If that tool is not available, ask in one short numbered list and stop.',
    '3. Ask only about what changes the result: scope, behaviour at the edges, failure, data that must be kept, who may use it, and how to know that it is done. Three to six questions are usually enough; never more than eight.',
    '4. Stop asking as soon as the user says so or dismisses a question. List what is still open as an assumption.',
    '5. Then write the agreed request under these headings: Goal, In scope, Out of scope, Decisions, Assumptions, Done when.',
    '6. End there. Tell the user to correct it, or to set Agent back to Auto and reply "go ahead". Do not start before that.',
    '',
    'If the user added nothing below, make your first question what they want to build or change.',
  ],
);

const FIX_TESTS = skill(
  'fix-tests',
  'Find out why tests fail and fix the real cause',
  '[test file or name]',
  [
    'Get the failing tests of this project to pass for the right reason.',
    '',
    '1. Run the tests the user named, or the ones related to the pending change, and read the first real failure.',
    '2. Decide with evidence whether the code or the test is wrong. A test that states the wanted behaviour is right.',
    '3. Fix the cause. Never skip, delete or loosen a test, raise a time limit or special-case the test to get a pass.',
    '4. If the test itself is wrong, say why before you change it.',
    '5. Run the failing tests again and then the tests around them.',
    '6. After three attempts without progress on one failure, stop and report what you learned.',
    '',
    EVIDENCE,
  ],
);

const WRITE_TESTS = skill(
  'write-tests',
  'Write tests for the changed code or a file you name',
  '[path or function]',
  [
    'Write tests for the code the user named, or for the pending change when nothing is named.',
    '',
    '1. Read two neighbouring tests first and follow their runner, layout, names and helpers. Add no new test library.',
    '2. Test behaviour that a caller can see: the ordinary case, the edges, a failure and a refused or hostile input.',
    '3. Prefer real objects. Mock only the network, the clock and other outside systems.',
    '4. Run the new tests. For the most important one, show that it fails when the behaviour is broken, then restore the code.',
    '5. Do not change the code under test. If you find a bug, report it with the test that shows it.',
    '6. Finish with what is covered and what is not.',
  ],
);

const DOCUMENT = skill(
  'document',
  'Update the documentation to match the code',
  '[path or topic]',
  [
    'Bring the documentation in line with the code the user named, or with the pending change when nothing is named.',
    '',
    '1. Find the documents that already describe it. Update those before you think of a new page.',
    '2. Check every statement, command, option and default against the code.',
    '3. Write for the reader of that document: what it does, how to use it, what goes wrong and what to do then.',
    '4. Comment code only where the reason is not obvious from reading it.',
    '5. Use plain words and short sentences, and run each example you add where that is safe.',
    '6. Finish with the files you changed and any document that is still wrong.',
  ],
);

const DEBUG = skill(
  'debug',
  'Find the cause of a problem with evidence before fixing it',
  '<what goes wrong>',
  [
    'Find the real cause of the problem the user describes, and only then fix it.',
    '',
    '1. State what happens and what should happen. If you cannot tell, ask one question.',
    '2. Reproduce it in the smallest way you can. If you cannot, say so and work from logs and code.',
    '3. Write down two or three possible causes and, for each, the observation that would rule it out.',
    '4. Collect that evidence: read the code path, look at recent commits, run a narrow check or add a temporary log line. Never log a password, token or personal data.',
    '5. Name the cause and the evidence for it before you edit. Fix that cause and not the symptom.',
    '6. Add a test that fails without the fix, run it, and remove every temporary log line.',
    '',
    EVIDENCE,
  ],
);

const RELEASE_NOTES = skill(
  'release-notes',
  'Write release notes from the commits since the last release',
  '[from..to or version]',
  [
    'Write release notes for the people who use this project. Do not tag, publish or push anything.',
    '',
    '1. Use the range the user named. Otherwise read the commits since the newest release tag; with no tag, ask where to start.',
    '2. Read the diff wherever a commit message does not say what changed for a user.',
    '3. Group the notes as New, Improved, Fixed and Needs action. Leave out empty groups and purely internal work.',
    '4. One line each: what the user can do now or what no longer goes wrong. No file names and no commit jargon.',
    '5. Put anything that breaks or needs a step first, with the exact step.',
    '6. Give the notes in your answer. Write them to a file only if the user asked, in the style of the existing changelog.',
  ],
);

export const BUILT_IN_TASK_SKILLS: readonly SkillDefinition[] = [
  VERIFY,
  SIMPLIFY,
  EXPLAIN_CHANGES,
  INIT,
  INTERVIEW,
  FIX_TESTS,
  WRITE_TESTS,
  DOCUMENT,
  DEBUG,
  RELEASE_NOTES,
];
