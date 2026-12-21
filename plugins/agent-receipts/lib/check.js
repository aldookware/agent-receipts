'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { detectTestCommand } = require('./detect');
const { runTests } = require('./runner');
const { scanCheats } = require('./cheats');
const { analyzeClaim } = require('./claim');
const gitx = require('./git');

// Picks the directory the tests should run from: where the config or a
// recognizable project lives, starting at cwd and falling back to the repo root.
function projectDir(cwd) {
  const candidates = [cwd, gitx.root(cwd)].filter(Boolean);
  for (const d of candidates) {
    if (fs.existsSync(path.join(d, '.agent-receipts.json')) || detectTestCommand(d)) return d;
  }
  return cwd;
}

// The whole product in one function: compare what was claimed with what is true.
function runCheck({ cwd, claimText, base }) {
  const dir = projectDir(cwd);
  const cfg = config.load(dir);
  const claim = analyzeClaim(claimText);
  const command = cfg.testCommand || detectTestCommand(dir);
  const test = command ? runTests(command, dir, cfg.timeoutSeconds) : null;
  const cheats = cfg.cheats === 'off' ? [] : scanCheats(dir, base);

  let verdict;
  if (!test || test.timedOut || test.error) verdict = 'UNVERIFIED';
  else if (!test.ok) verdict = claim.done ? 'NOT_DONE' : 'FAILING';
  else if (cheats.length) verdict = 'SUSPICIOUS';
  else verdict = 'VERIFIED';

  return { verdict, claim, command, test, cheats, cfg, dir };
}

module.exports = { runCheck, projectDir };
