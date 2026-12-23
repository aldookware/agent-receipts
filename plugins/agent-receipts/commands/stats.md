---
description: Show how often this agent's "done" claims turned out to be false
argument-hint: "[--days N] [--all]"
allowed-tools: Bash(node:*)
---

Run this command, then show its output to the user exactly as printed, inside a code block. Add nothing else.

```
node "${CLAUDE_PLUGIN_ROOT}/cli/agent-receipts.js" stats $ARGUMENTS
```
