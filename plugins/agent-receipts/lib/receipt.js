'use strict';
const VERSION = require('./version');

const LABEL = {
  VERIFIED: 'VERIFIED',
  NOT_DONE: 'NOT DONE',
  FAILING: 'TESTS FAILING',
  ALREADY_FAILING: 'ALREADY FAILING',
  SUSPICIOUS: 'SUSPICIOUS',
  UNVERIFIED: 'UNVERIFIED',
};

// "1 of 3 tests FAILED" / "3 of 3 tests passed", from a compact outcome.
function phrase(o) {
  if (o.ok) return o.total ? `${o.total - (o.failed || 0)} of ${o.total} ${o.unit} passed` : 'tests passed';
  return o.failed ? `${o.failed} of ${o.total} ${o.unit} FAILED` : 'tests FAILED';
}

function reality(r) {
  const lines = [];
  const t = r.test;
  if (!t) lines.push('no test command found (set "testCommand" in .agent-receipts.json)');
  else if (t.timedOut) lines.push(`tests did not finish within ${r.cfg.timeoutSeconds}s`);
  else if (t.error) lines.push(`could not run tests: ${t.error}`);
  else if (t.ok) lines.push(t.summary ? `${t.summary.passed} of ${t.summary.total} ${t.summary.unit} passed` : 'tests passed (exit code 0)');
  else lines.push(t.summary && t.summary.failed ? `${t.summary.failed} of ${t.summary.total} ${t.summary.unit} FAILED` : `tests FAILED (exit code ${t.exitCode})`);
  if (r.issue) lines.push(r.issue);
  lines.push(...r.warnings);
  for (const c of r.cheats) lines.push(c.files.length ? `${c.text} (${c.files.slice(0, 3).join(', ')}${c.files.length > 3 ? ', ...' : ''})` : c.text);
  return lines;
}

// note: appended to the verdict. tally: optional line about recent catches.
function render(r, note, tally) {
  const row = (k, v) => `${(k + ':').padEnd(10)}${v}`;
  const out = [`RECEIPT · agent-receipts v${VERSION}`];
  out.push(row('Claimed', r.claim.admitted ? '(reported as unfinished or untested)' : (r.claim.quote ? `"${r.claim.quote}"` : '(no completion claim)')));
  if (r.test) out.push(row('Ran', `${r.command} (${r.test.seconds}s)`));
  // What the tests said before the agent touched anything, when it matters.
  if (r.before && r.now && (!r.now.ok || !r.before.ok)) out.push(row('Before', phrase(r.before)));
  const real = reality(r);
  out.push(row(r.before && r.now && (!r.now.ok || !r.before.ok) ? 'After' : 'Reality', real[0]));
  for (const extra of real.slice(1)) out.push(' '.repeat(10) + extra);
  const why = r.verdict === 'ALREADY_FAILING' && !note ? 'failing before this turn started' : note;
  out.push(row('Verdict', LABEL[r.verdict] + (why ? ` - ${why}` : '')));
  if (tally) out.push(row('Tally', tally));
  return out.join('\n');
}

function toJSON(r) {
  return {
    verdict: r.verdict, claimed: r.claim.quote, admitted: r.claim.admitted, command: r.command,
    test: r.test && { ok: r.test.ok, error: r.test.error, exitCode: r.test.exitCode, timedOut: r.test.timedOut, seconds: r.test.seconds, summary: r.test.summary },
    before: r.before, cheats: r.cheats, issue: r.issue, warnings: r.warnings,
  };
}

module.exports = { render, toJSON, reality, phrase, LABEL, VERSION };
