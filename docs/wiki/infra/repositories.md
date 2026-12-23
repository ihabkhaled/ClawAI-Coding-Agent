# Repositories and providers

<!-- akinator:generated:begin -->
<!-- Facts extracted from the tree. This block is rewritten on every run;
     write outside it. -->

### Hosting

Remote URL and default branch are machine-local and are not generated; they are recorded in the curated section.

### CI provider

| Provider       | File                                                        |
| -------------- | ----------------------------------------------------------- |
| GitHub Actions | `.github/workflows/ci.yml`, `.github/workflows/release.yml` |

### Code owners

Nothing detected.

### .github

Nothing detected.

### Submodules

Nothing detected.

### Monorepo workspaces

Nothing detected.

Regenerate with: `python skills/akinator/scripts/extract_operations.py --write`
<!-- akinator:generated:end -->

## Repository ownership, access and branch policy

What the tree and GitHub settings show (re-read 2026-12-24):

- One public repository, default branch `main`, hosted on GitHub. Four workflows: `ci.yml`, `release.yml`, `security-scan.yml`, `publish-wiki.yml` ([infra](README.md)). There is no `CODEOWNERS`, no Dependabot configuration file in the tree, no submodule and no monorepo workspace.
- `main` blocks force-push and branch deletion, and tags `v*` are protected; no status check or review is required, because the gate is `npm run ship` ([GitHub settings](README.md#github-settings)). Work lands by `npm run ship` straight to `main`, not by pull request.
- The ClawAI platform (backend, web app) is a separate repository. This repository talks to it only through the HTTP contract in [API_CONTRACTS](../../API_CONTRACTS.md); the platform side of the billing integration is tracked in [BILLING_ENTITLEMENT_INTEGRATION_STATUS](../../BILLING_ENTITLEMENT_INTEGRATION_STATUS.md).
- Publishers: the VS Code Marketplace publisher is `clawai`; Open VSX is published only when `OVSX_PAT` is set.

Who may push or administer, and who reviews: _Unknown - ask the owner and record the answer._

Review when: a workflow, branch or tag protection, `CODEOWNERS` or the platform repository relationship changes.
Last verified: 2026-12-24 against version 1.148.0.
