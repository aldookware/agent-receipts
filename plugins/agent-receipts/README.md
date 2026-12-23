# Agent Receipts

Your coding agent says "Done. All tests pass." Agent Receipts checks.

Every time the agent finishes a turn in which code changed, this plugin runs your project's real test command itself, scans the changes for shortcuts, and prints what was claimed next to what is true:

```
RECEIPT · agent-receipts v0.3.0
Claimed:  "Done."
Ran:      npm test (0.2s)
Before:   2 of 4 tests FAILED
After:    1 of 4 tests FAILED
Verdict:  NOT DONE - sent back (attempt 1 of 2)
```

If the claim is false, the agent is sent back with the real test output, up to two times per request. An agent that says plainly that something still fails is allowed to stop. Run `/agent-receipts:stats` to see how often "done" turned out to be false.

## Install

For Codex, run these commands and approve the hooks with `/hooks` in a trusted project.

```sh
codex plugin marketplace add aldookware/agent-receipts
codex plugin add agent-receipts@aldookware
```

For Claude Code, use `claude plugin marketplace add aldookware/agent-receipts` followed by `claude plugin install agent-receipts@aldookware`.

## What it runs, reads, and sends

- **Runs:** your project's own test command (for example `npm test` or `pytest`), found automatically or set by you, plus read-only `git` commands. It runs them on your machine with Node.js: once in the background when a session starts, to learn what was already failing, and again each time the agent finishes a turn that changed code.
- **Reads:** the agent's last message, the model name from the session transcript, your git diff, and an optional `.agent-receipts.json` file in the project.
- **Writes:** a small state file per session in the plugin's data folder or your system temp folder, and one line per receipt in `~/.agent-receipts/history.jsonl`.
- **Shares with your agent** the receipt and, on a blocked failure, up to 25 lines of test output capped at 4,096 characters. Keep secrets out of commands and logs. The plugin has no upload service. Project commands can read your environment, access the network and modify files. Only enable it in trusted projects.

## What it catches

- Tests that fail after the agent said the work was done
- Test files deleted, tests newly skipped, tests or assertions removed
- The test command changed, or failures bypassed
- Its own settings file edited mid-turn to switch the check off

## Requirements

Node.js 18 or later and Git. Outside a Git repository, the hook can verify a completion claim by running tests alone. The receipt warns that the diff was not checked.

For untracked tests the hook scans new or changed source files since the prompt. The receipt warns about symlinks, unreadable files and files that exceed the shared 16 MiB scan budget.

## Configure

Optional `.agent-receipts.json` in the project root:

```json
{ "testCommand": "npm test", "timeoutSeconds": 300, "maxRetries": 2, "cheats": "block", "quiet": false, "baseline": true, "enabled": true }
```

Full documentation: https://github.com/aldookware/agent-receipts

MIT License.
