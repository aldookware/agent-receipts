'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('./config');
const { detectTestCommand } = require('./detect');
const { runTests } = require('./runner');
const { outcome } = require('./check');
const gitx = require('./git');
const state = require('./state');

// Knowing what was failing before the agent started is the only way to tell
// "the agent broke it" from "it was already broken". So when a turn starts on
// code we have no result for, the tests run once in the background.

const resultFile = (id) => state.file(id, '.baseline');
const pidFile = (id) => state.file(id, '.baseline-pid');
const CLI = fs.existsSync(path.join(__dirname, '..', 'cli', 'agent-receipts.js'))
  ? path.join(__dirname, '..', 'cli', 'agent-receipts.js')
  : path.join(__dirname, '..', 'agent-receipts.js');

function running(id) {
  try { process.kill(Number(fs.readFileSync(pidFile(id), 'utf8')), 0); return true; } catch { return false; }
}

// Called from a hook: returns at once, the tests run in a detached process.
function start(id, dir, cfg) {
  if (!cfg.baseline || !(cfg.testCommand || detectTestCommand(dir)) || running(id)) return;
  fs.mkdirSync(state.dir(), { recursive: true });
  const child = spawn(process.execPath, [CLI, 'baseline', '--session', String(id), '--dir', dir],
    { detached: true, stdio: 'ignore' });
  fs.writeFileSync(pidFile(id), String(child.pid));
  child.unref();
}

// The detached process itself.
function run(id, dir) {
  try {
    const cfg = config.load(dir);
    const command = cfg.testCommand || detectTestCommand(dir);
    const fp = gitx.fingerprint(dir);
    if (!command || fp === null) return;
    const result = outcome(runTests(command, dir, Math.min(cfg.timeoutSeconds, 120)));
    // Only trust the result if nothing changed while the tests were running.
    if (result && gitx.fingerprint(dir) === fp) fs.writeFileSync(resultFile(id), JSON.stringify({ fp, ...result }));
  } finally {
    try { fs.unlinkSync(pidFile(id)); } catch { /* already gone */ }
  }
}

// Stops a background run so it cannot collide with the real check.
function stop(id) {
  try {
    const pid = Number(fs.readFileSync(pidFile(id), 'utf8'));
    try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* not running */ } }
    fs.unlinkSync(pidFile(id));
  } catch { /* nothing to stop */ }
}

// The test outcome for exactly this state of the code, if we have one.
function lookup(id, fp, known) {
  if (fp === null || fp === undefined) return null;
  if (known && known.fp === fp) return known;
  try {
    const saved = JSON.parse(fs.readFileSync(resultFile(id), 'utf8'));
    return saved.fp === fp ? saved : null;
  } catch { return null; }
}

module.exports = { start, run, stop, lookup };
