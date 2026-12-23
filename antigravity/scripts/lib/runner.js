'use strict';
const { spawnSync } = require('child_process');
const { parseSummary, stripAnsi } = require('./parse');

function runTests(command, cwd, timeoutSeconds) {
  const env = { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' };
  delete env.NODE_TEST_CONTEXT; // lets a nested `node --test` report normally
  const started = Date.now();
  // The directory edition passes a fixed argument array. Only the standalone
  // CLI and hooks accept a project-defined shell command.
  const direct = Array.isArray(command);
  const r = spawnSync(direct ? command[0] : command, direct ? command.slice(1) : [], {
    cwd, env, shell: !direct, encoding: 'utf8',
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
    tail: output.slice(-4096).trim().split('\n').slice(-25).join('\n'),
  };
}

module.exports = { runTests };
