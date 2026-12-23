# Agent Receipts for the public plugin directory

This candidate checks one claim on request. It uses the same test parser and Git checks as the automatic edition. The [OpenAI submission guide](https://developers.openai.com/plugins/deploy/submission) currently excludes lifecycle hooks. The GitHub marketplace retains the full automatic version.

## Build and test

From the repository root, use Node.js 18+, npm, Git and Python 3.9+.

```sh
npm test
python3 directory/test_package.py -v
```

The second command builds and tests `dist/agent-receipts-0.3.0.zip`. For a build alone, run `python3 directory/build.py`. The source tree under `directory/` needs the shared libraries copied by this build. Use the generated ZIP for installation and review.

## Try the package locally

Extract the ZIP into a temporary marketplace before opening a fresh Codex session. This example uses a temporary Codex home so the two editions can share a plugin name without colliding.

```sh
trial="$(mktemp -d)"
mkdir -p "$trial/catalog/.agents/plugins" "$trial/catalog/plugins" "$trial/home"
cp .agents/plugins/marketplace.json "$trial/catalog/.agents/plugins/"
unzip -q dist/agent-receipts-0.3.0.zip -d "$trial/catalog/plugins/agent-receipts"
export CODEX_HOME="$trial/home"
codex plugin marketplace add "$trial/catalog"
codex plugin add agent-receipts@aldookware
codex plugin list
```

A new profile can require sign-in. In a trusted Git project with committed Node tests, ask “Check the claim that all tests pass against HEAD and show me the receipt.” For a direct check, run the following in the project from the same shell.

```sh
printf '%s' 'All tests pass.' | node "$trial/catalog/plugins/agent-receipts/skills/verify-receipt/scripts/check.js" node HEAD
```

| Scenario | Expected result |
| --- | --- |
| Passing suite with a clean diff | VERIFIED with test counts |
| Failing suite after a completion claim | NOT_DONE |
| Failure acknowledged in the claim | FAILING |
| Passing suite with a newly skipped test | SUSPICIOUS with filename |
| Skip added in the last commit, compared with HEAD~1 | SUSPICIOUS |
| Missing base or unsupported runner | UNVERIFIED before execution |
| Exit 0 without a recognized summary | UNVERIFIED |
| Project overrides in .agent-receipts.json | Ignored by the skill |
| Untracked test source is a symlink, unreadable or over the shared 16 MiB budget | Warning in the receipt, remaining files still checked |
| Only python3 is on PATH | The pytest runner uses python3 -m pytest -q |

Tests execute project code in the current environment. Only use a trusted project. The helper returns structured results and a short claim excerpt. It omits raw test logs and does not install hooks, send analytics or run a server. An unfamiliar runner format may prevent verification. Diff scanning is heuristic and includes the whole working tree, so findings may predate a request.

## Submission

Use the [Plugins dashboard](https://platform.openai.com/plugins) with a verified developer identity. Upload only the generated ZIP as a skills-only package. Confirm the developer name, listing, category, support link and icon. Review the automated checks, resolve any findings, then complete the required attestations and submit for review. Publication is a separate decision after approval.

Suggested release notes for 0.3.0

> The first on-demand edition compares a coding agent’s claim with a fresh test run and checks Git changes for skipped tests, missing assertions and weakened test commands. It requires Git, Node.js 18+ and a supported local test runner. It never installs automatic hooks.
