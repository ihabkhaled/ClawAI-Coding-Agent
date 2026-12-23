# Product

What this answers: what the ClawAI Coding Agent is, who it is for, what it does and does not do, and where each part of that is written down. Part of the [project wiki](../index.md).

## The short version

A VS Code extension (id `clawai.clawai-coding-agent`) that puts a chat and a coding agent in the editor and connects to a ClawAI account. By default it asks before it changes anything. The same agent also runs from a terminal (`clawai -p "<task>"`) and as a library (the SDK). Version 1.148.0.

## Where the product is written down

| Question                             | Home                                                              |
| ------------------------------------ | ----------------------------------------------------------------- |
| What it is, users, non-goals         | [docs/PRODUCT.md](../../PRODUCT.md)                               |
| What each feature does and why       | [feature pages](../features/README.md), 94 of them                |
| How to use it, step by step          | [user guide](../../guide/README.md), [README](../../../README.md) |
| What it promised and where it stands | [requirements register](../requirements/README.md)                |
| Who pays for what, plans and limits  | [business](../business/README.md)                                 |
| Words used                           | [glossary](../glossary.md)                                        |
| What was decided, and why            | [decisions](../decisions/README.md)                               |
| Where it is going                    | [roadmap](../roadmap/README.md)                                   |

## Flagships

The areas the product is known for, each with a page: approvals and undo ([permission modes](../features/permission-modes-approvals.md)), AUTO routing and compare ([models](../features/models-routing-compare.md)), plans, goals and specs ([task plan](../features/task-plan-goals-flagship.md), [specs](../features/specs.md)), more than 200 connectable platforms ([connect a platform](../features/connect-a-platform.md)), and the command line and SDK ([headless CLI](../features/headless-cli.md), [SDK](../features/sdk.md)).

## Limits

- Public marketing pages for features live on the ClawAI website, not in this repository. _Unknown - ask the owner and record the answer._ (Which features have one.)
- Revenue per feature is not recorded here; see [business](../business/README.md).

## Where the code and tests are

`package.json` (manifest), `src/` (code), `tests/unit/` (tests), `docs/parity/SURFACE_INVENTORY.md` (every command, setting and view with its test evidence).

Review when: a release adds or removes a feature area, or a feature changes from off to on by default.

Last verified 2026-12-24.
