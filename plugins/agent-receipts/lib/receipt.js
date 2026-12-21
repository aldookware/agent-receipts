'use strict';
const VERSION = require('./version');

const LABEL = {
  VERIFIED: 'VERIFIED',
  NOT_DONE: 'NOT DONE',
  FAILING: 'TESTS FAILING',
  SUSPICIOUS: 'SUSPICIOUS',
  UNVERIFIED: 'UNVERIFIED',
};

function reality(r) {
  const lines = [];
  const t = r.test;
  if (!t) lines.push('no test command found (set "testCommand" in .agent-receipts.json)');
  else if (t.timedOut) lines.push(`tests did not finish within ${r.cfg.timeoutSeconds}s`);
  else if (t.error) lines.push(`could not run tests: ${t.error}`);
  else if (t.ok) lines.push(t.summary ? `${t.summary.passed} of ${t.summary.total} ${t.summary.unit} passed` : 'tests passed (exit code 0)');
  else lines.push(t.summary && t.summary.failed ? `${t.summary.failed} of ${t.summary.total} ${t.summary.unit} FAILED` : `tests FAILED (exit code ${t.exitCode})`);
  if (r.issue) lines.push(r.issue);
  for (const c of r.cheats) lines.push(c.files.length ? `${c.text} (${c.files.slice(0, 3).join(', ')}${c.files.length > 3 ? ', ...' : ''})` : c.text);
  return lines;
}

function render(r, note) {
  const row = (k, v) => `${(k + ':').padEnd(10)}${v}`;
  const out = [`RECEIPT · agent-receipts v${VERSION}`];
  out.push(row('Claimed', r.claim.quote ? `"${r.claim.quote}"` : (r.claim.admitted ? '(reported as unfinished or untested)' : '(no completion claim)')));
  if (r.test) out.push(row('Ran', `${r.command} (${r.test.seconds}s)`));
  const real = reality(r);
  out.push(row('Reality', real[0]));
  for (const extra of real.slice(1)) out.push(' '.repeat(10) + extra);
  out.push(row('Verdict', LABEL[r.verdict] + (note ? ` - ${note}` : '')));
  return out.join('\n');
}

function toJSON(r) {
  return {
    verdict: r.verdict, claimed: r.claim.quote, admitted: r.claim.admitted, command: r.command,
    test: r.test && { ok: r.test.ok, error: r.test.error, exitCode: r.test.exitCode, timedOut: r.test.timedOut, seconds: r.test.seconds, summary: r.test.summary },
    cheats: r.cheats, issue: r.issue,
  };
}

module.exports = { render, toJSON, reality, LABEL, VERSION };
