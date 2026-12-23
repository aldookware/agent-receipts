# Agent Receipts

Your coding agent says "Done. All tests pass." Agent Receipts checks.

Every time Antigravity finishes a turn in which code changed, Agent Receipts independently runs your project's test command, checks before-and-after baseline failures, scans the git diff for shortcuts (deleted test files, added skips, removed assertions, bypassed exit codes, or mid-turn settings tampering), and compares the agent's completion claim against reality.

If the agent falsely claims completion while tests fail — or weakens tests — the `Stop` hook sends the agent back (`{"decision": "continue"}`) with the receipt and failing test output:

```text
RECEIPT · agent-receipts v0.3.0
Claimed:  "Done."
Ran:      npm test (0.2s)
Before:   2 of 4 tests FAILED
After:    1 of 4 tests FAILED
Verdict:  NOT DONE - sent back (attempt 1 of 2)
Tally:    1 false "done" claim caught in the last 7 days
```

It runs locally with zero model calls, zero network requests, and zero dependencies beyond Node 18+ and `git`.

## Where Plugin Hooks Run

- **Antigravity App & Antigravity CLI**: Plugin lifecycle hooks (`hooks.json`) run automatically whenever this plugin is enabled.
- **Standalone Antigravity IDE**: Plugin-bundled hooks are not loaded by the standalone IDE; install hooks directly into `.agents/hooks.json` or `~/.gemini/config/hooks.json` via `agent-receipts install antigravity`.

## Viewing Receipts & Stats

Antigravity's native `Stop` hook only supports `{"decision": "continue", "reason": "..."}` (shown to the agent when sent back); it has no user-facing message field for non-blocking verdicts. Every checked turn — including `VERIFIED`, `TESTS FAILING`, `ALREADY FAILING`, `SUSPICIOUS`, and `NOT DONE` — is recorded locally in `~/.agent-receipts/history.jsonl`.

To inspect your receipts and catch rate anytime:

- Ask Antigravity or invoke `/check-receipts` to run `stats`, `log`, or an on-demand `check`.
- Or run `agent-receipts stats` / `agent-receipts log` from your terminal.

## What's Included

- **Lifecycle hooks (`hooks.json`)**: `SessionStart`, `PreInvocation`, and `Stop` hooks that verify turns where code changed (turns with no code edits are skipped at zero cost) and run a background baseline test check at session start.
- **On-demand skill (`/check-receipts`)**: Run a manual receipt check, view `stats` or `log`, or generate a `.agent-receipts.json` configuration file.

## Optional Configuration

Create `.agent-receipts.json` in your project root (or invoke `/check-receipts` to generate one):

```json
{
  "enabled": true,
  "testCommand": "npm test -- --silent",
  "timeoutSeconds": 300,
  "maxRetries": 2,
  "cheats": "block",
  "quiet": false,
  "baseline": true
}
```

`cheats` accepts `"block"`, `"warn"`, or `"off"`. Point `testCommand` at a fast targeted suite if your full suite is slow. Set `baseline` to `false` if your tests need an exclusive resource such as a fixed port.
