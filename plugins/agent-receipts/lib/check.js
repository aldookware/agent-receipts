'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { detectTestCommand } = require('./detect');
const { evaluate } = require('./evaluate');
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
function runCheck({ cwd, claimText, base, cfg }) {
  const dir = cfg ? cwd : projectDir(cwd);
  cfg = cfg || config.load(dir);
  const claim = analyzeClaim(claimText);
  const command = cfg.testCommand || detectTestCommand(dir);
  return evaluate({ dir, cfg, claim, command, base });
}

module.exports = { runCheck, projectDir };
