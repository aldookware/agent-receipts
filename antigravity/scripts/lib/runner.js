'use strict';
const { spawnSync } = require('child_process');
const { parseSummary, stripAnsi } = require('./parse');

function runTests(command, cwd, timeoutSeconds) {
  const env = { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' };
  delete env.NODE_TEST_CONTEXT; // lets a nested `node --test` report normally
  const started = Date.now();
  const r = spawnSync(command, {
    cwd, env, shell: true, encoding: 'utf8',
    timeout: timeoutSeconds * 1000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024,
  });
  const output = stripAnsi(`${r.stdout || ''}\n${r.stderr || ''}`);
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
  const exitCode = typeof r.status === 'number' ? r.status : null;
  return {
    command,
    ok: exitCode === 0 && !timedOut,
    exitCode,
    timedOut,
    error: r.error && !timedOut ? r.error.message : null,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    summary: parseSummary(output),
    tail: output.trim().split('\n').slice(-25).join('\n'),
  };
}

module.exports = { runTests };
