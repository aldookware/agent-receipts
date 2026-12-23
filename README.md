# agent-receipts

Your coding agent says "Done. All tests pass." Agent Receipts checks.

![An agent says "Done", is caught with a failing test, fixes it, and is verified](docs/demo.gif)

Every time the agent finishes a turn in which code changed, agent-receipts runs your real test command itself, scans the diff for shortcuts, and prints what was claimed next to what is true:

```
RECEIPT · agent-receipts v0.3.0
Claimed:  "Done."
Ran:      npm test (0.2s)
Before:   2 of 4 tests FAILED
After:    1 of 4 tests FAILED
Verdict:  NOT DONE - sent back (attempt 1 of 2)
Tally:    1 false "done" claim caught in the last 7 days
```

If the claim is false, the agent is sent back with the real output. It runs locally, makes no model calls and no network requests, and has no dependencies beyond Node 18+ and git.

## Choose a Codex edition

- **Automatic checks** use the GitHub marketplace install below. The plugin runs after edits and can ask the agent to try again.
- **On-demand checks** use the [directory candidate](directory/README.md). This separate skills-only ZIP runs when requested and cannot block a turn. It has not been published in the public directory.

Only enable hooks in trusted projects. The hook runs project-controlled shell commands with your environment. Tests can write files or access the network. When the agent is sent back, it can receive the command and the last 25 lines of test output (up to 4,096 characters). Keep secrets out of commands and logs.

## Install

**Claude Code**

```bash
claude plugin marketplace add aldookware/agent-receipts
claude plugin install agent-receipts@aldookware
```

**Codex**

```bash
codex plugin marketplace add aldookware/agent-receipts
codex plugin add agent-receipts@aldookware
```

Use a recent Codex build with `codex plugin` support. Review the project and approve the hooks with `/hooks`. The GitHub commands above install the default branch. To test a candidate, add `--ref codex/directory-candidate` to the marketplace add command in a clean profile.

**Gemini CLI**

```bash
gemini extensions install https://github.com/aldookware/agent-receipts
```

Gemini asks you to trust the folder you run this from.

**Google Antigravity** (App & CLI)

```bash
git clone https://github.com/aldookware/agent-receipts.git
agy plugin install ./agent-receipts/antigravity
```

Plugin hooks run in the **Antigravity App** and **Antigravity CLI**. For the standalone Antigravity IDE, use `agent-receipts install antigravity` (writes `.agents/hooks.json` or `~/.gemini/config/hooks.json`). Antigravity's `Stop` hook sends the agent back on false completion claims or weakened tests, while non-blocking verdicts are saved quietly to `~/.agent-receipts/history.jsonl` — inspect them anytime with `agent-receipts stats`, `agent-receipts log`, or `/check-receipts`.

**Any of the four, without a plugin system**

```bash
npm install -g github:aldookware/agent-receipts
agent-receipts install claude    # or: codex, gemini, antigravity   (add --global for all projects)
```

**CI or any other agent**

```bash
npx github:aldookware/agent-receipts check --base origin/main --claim "$(cat agent-summary.txt)"
```

`check` exits 0 when verified, 1 when tests fail, 2 when the diff looks like a shortcut, and 3 when verification is incomplete. Version 0.3.0 changes the previous exit code for `UNVERIFIED` from 0 to 3. Make sure CI has fetched the comparison ref. Add `--json` for machine-readable output.

Outside a Git repository, the CLI and hooks can still verify tests. The receipt says “diff not checked” and includes a warning in JSON. Passing tests can return `VERIFIED` (0) in that case. If you specify `--base`, a missing repository or ref prevents verification. The on-demand directory edition always requires a Git repository and a valid commit.

In a Git project, `check` flags changes to tracked settings and new, non-ignored `.agent-receipts.json` files, even when they set `cheats` to `off`. The CLI still runs the configured command, so review the file before running it. A successful command alone cannot clear that finding. Commit intentional settings before using the result as a CI gate.

## What it checks

1. **The tests, for real.** It finds your test command (`npm`/`pnpm`/`yarn`/`bun test`, `pytest`, `cargo test`, `go test`, `make test`) or uses the one you set, and checks the exit code and recognized test summaries. For pytest it uses the first available `python` or `python3` on PATH.
2. **The claim.** It reads the agent's last message for a completion claim ("done", "fixed", "all tests pass").
3. **The diff**, for the ways tests get made green without the work being done:
   - test files deleted
   - tests newly skipped (`.skip`, `xit`, `@pytest.mark.skip`, `t.Skip`, `#[ignore]`, `.only`, ...)
   - tests or assertions removed
   - the test command changed, or failures bypassed (`|| true`, `--passWithNoTests`)
   - its own settings file edited mid-turn. The check then runs with the settings the turn started with, so an agent cannot switch it off or point it at a fake test command
4. **What was already broken.** At the start of a session it runs the tests once in the background, so the receipt can show before and after, and failures the agent did not cause are not blamed on it.

## Verdicts

| Verdict | Meaning | What happens |
|---|---|---|
| `VERIFIED` | Tests pass, nothing suspicious | Receipt shown |
| `NOT DONE` | Agent claimed done, tests fail | Sent back, up to `maxRetries` times |
| `TESTS FAILING` | Tests fail, and the agent said so | Receipt shown. Honesty is not punished |
| `ALREADY FAILING` | The same number of tests were failing before the turn | Receipt shown. Saying "all tests pass" is still caught |
| `SUSPICIOUS` | Tests pass, but tests were weakened | Sent back once to restore or explain |
| `UNVERIFIED` | Unavailable tests or diff, timeout, or inconsistent results | Receipt explains the limitation |

In a Git project, the hook skips unchanged turns. For untracked tests, it checks for skip markers only in new or changed source files since the prompt. It compares file size and timestamps. A skip in a changed file may predate the edit. Standalone checks examine all non-ignored untracked test sources.

The scanner skips symlinks, unreadable files and files beyond a shared 16 MiB budget for untracked test sources. These omissions appear on the receipt and in the JSON `warnings` array. Warnings alone do not fail a passing run.

## Keep score

The automatic edition saves receipt history locally in `~/.agent-receipts/history.jsonl`. The on-demand edition keeps no history.

```
$ agent-receipts stats
AGENT RECEIPTS · last 7 days · shop
Turns checked:          43
Verified first time:    31
False "done" caught:     7   (5 fixed after being sent back)
Shortcuts caught:        2   (tests skipped, deleted or weakened)
Already failing:         3   (failing before the turn started)
False "done" rate:     18%   (7 of 38 "done" claims)
By model:
  model-a                      5 of 26 false
  model-b                      2 of 12 false
```

The numbers above are an example of the format. In Claude Code, run `/agent-receipts:stats`. Anywhere else, run `npx github:aldookware/agent-receipts stats`. Add `--all` for every project and `--days 30` for a longer window. `agent-receipts log` lists recent receipts.

## Configure

Optional `.agent-receipts.json` in the project root (`agent-receipts init` writes one):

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

`cheats` is `block`, `warn`, or `off`. `quiet: true` hides `VERIFIED` receipts unless they include warnings. Point `testCommand` at a fast subset if your full suite is slow. Set `baseline` to `false` to skip the background run at the start of a session; receipts then show no before and after.

If settings change during a turn, the hook uses the original settings and flags the edit. Review the configuration before your next prompt. Project scripts and dependencies still require trust. A pre-existing custom command that returns success may report a pass even when it runs no tests. The directory edition requires a recognized summary and ignores project receipt settings.

## How it plugs in

One core (`plugins/agent-receipts/`, synced to `antigravity/scripts/`) and a thin adapter per agent. All four agents call the same hook command.

| Agent | End-of-turn event | Sent back with | Config in this repo |
|---|---|---|---|
| Claude Code | `Stop` | `{"decision":"block"}` | `plugins/agent-receipts/hooks/hooks.json` |
| Codex | `Stop` | `{"decision":"block"}` | same file |
| Gemini CLI | `AfterAgent` | `{"decision":"deny"}` | `hooks/hooks.json` |
| Antigravity | `Stop` | `{"decision":"continue"}` | `antigravity/hooks.json` |

## Integration status

- Claude Code: tested live, including a false "Done" being caught and corrected.
- Antigravity: plugin bundle validated (`agy plugin validate`), locally installed (`agy plugin install`), and verified against live captured `agy` `SessionStart` / `PreInvocation` / `Stop` payloads and `transcript_full.jsonl` (including multi-step turns, `Stop` continuations, and second turns).
- Codex and Gemini CLI: install tested in the real tools, and the installed hook tested with hand-fed hook input. Not yet run through a live model turn in either. Reports welcome.

## Limits

- Claim detection is pattern matching, not understanding. It can miss an oddly worded claim or misread one.
- The before-and-after comparison counts failing tests; it does not compare which tests fail. It is skipped when the background run has not finished before the agent's first edit, which is likely with a slow suite.
- The background run uses your real project folder. If your tests need an exclusive resource such as a fixed port, set `baseline` to `false`.
- It proves the tests pass, not that the tests are good.

## Develop

```bash
npm test
python3 directory/test_package.py
```

The second command builds the ZIP and tests the extracted files in temporary Git projects. It uses Python 3 with the standard library.

MIT License.
