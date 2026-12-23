#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');

const HELP = `agent-receipts - proof of what your coding agent actually did

Usage:
  agent-receipts check [options]   Run the project's tests and scan the diff for shortcuts
      --claim <text>               What the agent said (e.g. "Done, all tests pass")
      --claim-file <path>          Read the claim from a file
      --base <git-ref>             Compare against this ref (default: HEAD)
      --json                       Machine-readable output
  agent-receipts hook              Agent hook entry point (reads the hook JSON on stdin)
  agent-receipts install <agent>   Add hooks to an agent's config: claude | codex | gemini | antigravity
      --global                     Write to your home directory instead of this project
  agent-receipts init              Write a .agent-receipts.json with the detected test command
  agent-receipts stats             How often "done" turned out to be false
      --days <n>                   Look back this many days (default: 7)
      --all                        Every project on this machine, not just this one
      --json                       Machine-readable output
  agent-receipts log               Recent receipts for this project
      -n <count>                   How many to show (default: 15)
      --all                        Every project on this machine

Exit codes for check: 0 verified, 1 tests failing, 2 suspicious, 3 unverified.`;

function arg(args, name) {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
}

function main() {
  const [cmd, ...args] = process.argv.slice(2);

  if (cmd === 'hook') {
    let out = null;
    try {
      const raw = fs.readFileSync(0, 'utf8');
      out = require('../lib/hook').handle(raw.trim() ? JSON.parse(raw) : {});
    } catch (e) {
      // A broken check must never break the agent's session.
      process.stderr.write(`agent-receipts: ${e.message}\n`);
    }
    if (out) process.stdout.write(JSON.stringify(out));
    return 0;
  }

  if (cmd === 'check') {
    const { runCheck } = require('../lib/check');
    const { render, toJSON } = require('../lib/receipt');
    if (args.includes('--base') && !arg(args, '--base')) throw new Error('--base requires a Git ref');
    const claimFile = arg(args, '--claim-file');
    const claimText = claimFile ? fs.readFileSync(claimFile, 'utf8') : arg(args, '--claim') || '';
    const r = runCheck({ cwd: process.cwd(), claimText, base: arg(args, '--base') });
    console.log(args.includes('--json') ? JSON.stringify(toJSON(r), null, 2) : render(r));
    return require('../lib/evaluate').exitCode(r);
  }

  if (cmd === 'stats' || cmd === 'log') {
    const history = require('../lib/history');
    const { projectDir } = require('../lib/check');
    const all = args.includes('--all');
    const project = all ? null : projectDir(process.cwd());
    if (cmd === 'log') {
      const n = Number(arg(args, '-n')) || 15;
      console.log(history.renderLog(history.read({ project }).slice(-n)));
      return 0;
    }
    const days = Number(arg(args, '--days')) || 7;
    const s = history.stats(history.read({ days, project }));
    console.log(args.includes('--json') ? JSON.stringify(s, null, 2)
      : history.renderStats(s, { days, scope: all ? 'all projects' : path.basename(project) }));
    return 0;
  }

  // Internal: the background test run started by the hooks.
  if (cmd === 'baseline') {
    require('../lib/baseline').run(arg(args, '--session'), arg(args, '--dir'));
    return 0;
  }

  if (cmd === 'install') {
    const agent = args.find((a) => !a.startsWith('--'));
    const { file, added } = require('../lib/install').install(agent, { global: args.includes('--global') });
    console.log(added ? `Added agent-receipts hooks to ${file}` : `agent-receipts hooks already present in ${file}`);
    return 0;
  }

  if (cmd === 'init') {
    const { detectTestCommand } = require('../lib/detect');
    const { DEFAULTS } = require('../lib/config');
    const file = path.join(process.cwd(), '.agent-receipts.json');
    if (fs.existsSync(file)) { console.log('.agent-receipts.json already exists'); return 0; }
    const cfg = { ...DEFAULTS, testCommand: detectTestCommand(process.cwd()) };
    fs.writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
    console.log(`Wrote .agent-receipts.json (test command: ${cfg.testCommand || 'none detected, set "testCommand"'})`);
    return 0;
  }

  console.log(HELP);
  return cmd && cmd !== 'help' && cmd !== '--help' ? 1 : 0;
}

try { process.exitCode = main(); }
catch (e) { console.error(`agent-receipts: ${e.message}`); process.exitCode = 1; }
