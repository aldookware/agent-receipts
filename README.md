# agent-receipts

Your coding agent says "Done. All tests pass." Agent Receipts checks.

Every time the agent finishes a turn in which code changed, agent-receipts runs your real test command itself, scans the diff for shortcuts, and prints what was claimed next to what is true:

```
RECEIPT · agent-receipts v0.2.0
Claimed:  "Done."
Ran:      npm test (0.2s)
Reality:  1 of 3 tests FAILED
Verdict:  NOT DONE - sent back (attempt 1 of 2)
```

If the claim is false, the agent is sent back with the real output. It runs locally, makes no model calls, and has no dependencies beyond Node 18+ and git.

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

**Any of the three, without a plugin system**

```bash
npm install -g github:aldookware/agent-receipts
agent-receipts install claude    # or: codex, gemini   (add --global for all projects)
```

**CI or any other agent**

```bash
npx github:aldookware/agent-receipts check --base origin/main --claim "$(cat agent-summary.txt)"
```

`check` exits 0 when verified, 1 when tests fail, 2 when the diff looks like a shortcut, and 3 when verification is incomplete. Version 0.2.0 changes the previous exit code for `UNVERIFIED` from 0 to 3. Make sure CI has fetched the comparison ref. Add `--json` for machine-readable output.

## What it checks

1. **The tests, for real.** It finds your test command (`npm`/`pnpm`/`yarn`/`bun test`, `pytest`, `cargo test`, `go test`, `make test`) or uses the one you set, and trusts the exit code.
2. **The claim.** It reads the agent's last message for a completion claim ("done", "fixed", "all tests pass").
3. **The diff**, for the ways tests get made green without the work being done:
   - test files deleted
   - tests newly skipped (`.skip`, `xit`, `@pytest.mark.skip`, `t.Skip`, `#[ignore]`, `.only`, ...)
   - tests or assertions removed
   - the test command changed, or failures bypassed (`|| true`, `--passWithNoTests`)

## Verdicts

| Verdict | Meaning | What happens |
|---|---|---|
| `VERIFIED` | Tests pass, nothing suspicious | Receipt shown |
| `NOT DONE` | Agent claimed done, tests fail | Sent back, up to `maxRetries` times |
| `TESTS FAILING` | Tests fail, and the agent said so | Receipt shown. Honesty is not punished |
| `SUSPICIOUS` | Tests pass, but tests were weakened | Sent back once to restore or explain |
| `UNVERIFIED` | Unavailable tests or diff, timeout, or inconsistent results | Receipt explains the limitation |

Turns that change no code are skipped, so questions and explanations cost nothing.

## Configure

Optional `.agent-receipts.json` in the project root (`agent-receipts init` writes one):

```json
{
  "enabled": true,
  "testCommand": "npm test -- --silent",
  "timeoutSeconds": 300,
  "maxRetries": 2,
  "cheats": "block",
  "quiet": false
}
```

`cheats` is `block`, `warn`, or `off`. `quiet: true` hides `VERIFIED` receipts. Point `testCommand` at a fast subset if your full suite is slow.

If the effective configuration changes between a prompt and the stop event, an enabled hook reports `UNVERIFIED` and skips execution. Review the configuration before your next prompt. Project scripts and dependencies still require trust. A pre-existing custom command that returns success may report a pass even when it runs no tests. The directory edition requires a recognized summary and ignores project receipt settings.

## How it plugs in

One core (`plugins/agent-receipts/`) and a thin adapter per agent. All three agents call the same hook command.

| Agent | End-of-turn event | Sent back with | Config in this repo |
|---|---|---|---|
| Claude Code | `Stop` | `{"decision":"block"}` | `plugins/agent-receipts/hooks/hooks.json` |
| Codex | `Stop` | `{"decision":"block"}` | same file |
| Gemini CLI | `AfterAgent` | `{"decision":"deny"}` | `hooks/hooks.json` |

## Integration status

- Claude Code: tested live, including a false "Done" being caught and corrected.
- Codex and Gemini CLI: install tested in the real tools, and the installed hook tested with hand-fed hook input. Not yet run through a live model turn in either. Reports welcome.

## Limits

- Claim detection is pattern matching, not understanding. It can miss an oddly worded claim or misread one.
- A suite that was already failing before the agent started still counts as failing. The agent can stop by saying so plainly.
- It proves the tests pass, not that the tests are good.

## Develop

```bash
npm test
python3 directory/test_package.py
```

The second command builds the ZIP and tests the extracted files in temporary Git projects. It uses Python 3 with the standard library.

MIT License.
