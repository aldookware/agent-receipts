'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { detectTestCommand } = require('./detect');
const { runTests } = require('./runner');
const { scanCheats } = require('./cheats');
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
  if (!test || test.timedOut || test.error) return null;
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
function runCheck({ cwd, claimText, base, before = null, cfg = null, extraFindings = [], scanConfig = true }) {
  const dir = projectDir(cwd);
  cfg = cfg || config.load(dir);
  const claim = analyzeClaim(claimText);
  const command = cfg.testCommand || detectTestCommand(dir);
  const test = command ? runTests(command, dir, cfg.timeoutSeconds) : null;
  const cheats = [...(cfg.cheats === 'off' ? [] : scanCheats(dir, base, { scanConfig })), ...extraFindings];
  const now = outcome(test);

  let verdict;
  if (!now) verdict = 'UNVERIFIED';
  else if (!now.ok) {
    // Failing before the turn started excuses "done", but not "the tests pass".
    if (before && before.ok === false && untouched(now, before) && !claim.testsPass) verdict = 'ALREADY_FAILING';
    else verdict = claim.done ? 'NOT_DONE' : 'FAILING';
  } else if (cheats.length) verdict = 'SUSPICIOUS';
  else verdict = 'VERIFIED';

  return { verdict, claim, command, test, now, before, cheats, cfg, dir };
}

module.exports = { runCheck, projectDir, outcome };
