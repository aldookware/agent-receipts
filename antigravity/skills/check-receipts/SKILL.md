---
name: check-receipts
description: >-
  Run Agent Receipts on demand to independently execute the repository's test
  suite, scan the git diff for skipped or weakened tests, inspect saved receipt
  stats and history logs, or initialize a .agent-receipts.json config. Use when
  the user asks for a receipt check, receipt stats/log, test integrity
  verification, or agent-receipts configuration.
---

# Agent Receipts Check

Agent Receipts automatically verifies code changes via Antigravity lifecycle
hooks when a turn finishes (recording every receipt to
`~/.agent-receipts/history.jsonl`), and also provides on-demand CLI commands
for the current workspace.

Resolve `<plugin-root>` as the directory two levels above this `SKILL.md`.

## On-Demand Verification

Run the bundled script from the user's active workspace root:

```bash
node "<plugin-root>/scripts/agent-receipts.js" check
```

Useful flags:

- `--base <git-ref>`: compare the diff against a branch or commit (for example
  `--base origin/main`).
- `--claim "<text>"`: compare a specific completion claim against actual test
  results.
- `--json`: emit structured JSON output for reporting or CI.

Exit codes:

- `0`: `VERIFIED` (tests pass and the diff looks clean).
- `1`: `NOT_DONE` or `FAILING` (tests failed).
- `2`: `SUSPICIOUS` (diff deleted test files, added skips, removed assertions,
  modified `.agent-receipts.json`, or bypassed test failures).
- `3`: `UNVERIFIED` (no test command, a timeout, an unavailable comparison
  ref, or a test summary that contradicts the exit code).

## View Receipt Stats and History Log

Because Antigravity's `Stop` hook only returns a message when sending the agent
back, use `stats` and `log` to inspect all recorded turns (including `VERIFIED`
and `ALREADY FAILING` verdicts):

```bash
node "<plugin-root>/scripts/agent-receipts.js" stats          # --days 30, --all, --json
node "<plugin-root>/scripts/agent-receipts.js" log -n 15      # --all
```

## Project Configuration

To create a `.agent-receipts.json` file with the auto-detected test command in
the current project root:

```bash
node "<plugin-root>/scripts/agent-receipts.js" init
```

Users can customize `enabled`, `testCommand`, `timeoutSeconds`, `maxRetries`,
`cheats` (`"block"`, `"warn"`, or `"off"`), `quiet`, and `baseline` in
`.agent-receipts.json`.
