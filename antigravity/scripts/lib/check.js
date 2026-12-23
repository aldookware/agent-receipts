'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { detectTestCommand } = require('./detect');
const { evaluate } = require('./evaluate');
const { analyzeClaim } = require('./claim');
const gitx = require('./git');

function real(d) {
  try { return fs.realpathSync(d); } catch { return d; }
}

// Picks the directory the tests should run from: where the config or a
// recognizable project lives, starting at cwd and falling back to the repo root.
function projectDir(cwd) {
  const candidates = [cwd, gitx.root(cwd)].filter(Boolean);
  for (const d of candidates) {
    if (fs.existsSync(path.join(d, config.FILE)) || detectTestCommand(d)) return real(d);
  }
  return real(cwd);
}

// A compact record of one test run, small enough to keep between turns.
function outcome(test) {
  if (!test || test.timedOut || test.error || test.exitCode === null) return null;
  const s = test.summary;
  return { ok: test.ok, failed: s ? s.failed : null, total: s ? s.total : null, unit: s ? s.unit : 'tests' };
}

// True when exactly as much is failing now as before the turn: the agent did
// not touch it. Fewer failures means the agent was working on them, and more
// means it broke something, so neither is excused.
function untouched(now, before) {
  if (now.failed === null || before.failed === null) return true;
  return now.failed === before.failed;
}

// The whole product in one function: compare what was claimed with what is true.
//   before         outcome() of the tests before this turn, when known
//   cfg            settings to use instead of the file on disk
//   extraFindings  shortcuts the caller noticed itself
//   scanConfig     false when the caller tracks settings edits itself
function runCheck({ cwd, claimText, base, before = null, cfg = null, extraFindings = [], scanConfig = true, untrackedBefore }) {
  const dir = projectDir(cwd);
  cfg = cfg || config.load(dir);
  const claim = analyzeClaim(claimText);
  const command = cfg.testCommand || detectTestCommand(dir);
  const result = evaluate({ dir, cfg, claim, command, base, extraFindings, scanConfig, untrackedBefore });
  const now = outcome(result.test);
  // A pre-existing failure excuses "done" but never a claim that tests pass.
  if (now && !now.ok && before && !before.ok && untouched(now, before) && !claim.testsPass) {
    result.verdict = 'ALREADY_FAILING';
  }
  return { ...result, now, before };
}

module.exports = { runCheck, projectDir, outcome };
