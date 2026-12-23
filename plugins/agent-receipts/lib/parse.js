'use strict';

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, '');

const num = (text, re) => { const m = text.match(re); return m ? Number(m[1]) : 0; };

// Best-effort pass/fail/skip counts from common test runners. Null if unrecognized.
// A contradictory summary can prevent verification even when the command exits 0.
function parseSummary(output) {
  const lines = output.split('\n');
  const last = (re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return lines[i]; return null; };
  let l;

  // jest / vitest: "Tests:  3 failed, 38 passed, 41 total" / "Tests  3 failed | 38 passed (41)"
  if ((l = last(/^\s*Tests:?\s+.*\d+ (passed|failed)/))) {
    return counts(num(l, /(\d+) passed/), num(l, /(\d+) failed/), num(l, /(\d+) (?:skipped|todo|pending)/));
  }
  // pytest: "3 failed, 38 passed, 2 skipped in 0.12s"
  if ((l = last(/\d+ (passed|failed|error|errors)\b.* in [\d.]+s/))) {
    return counts(num(l, /(\d+) passed/), num(l, /(\d+) failed/) + num(l, /(\d+) errors?/), num(l, /(\d+) skipped/));
  }
  // node:test: "# pass 38" / "ℹ fail 3"
  if (last(/^(#|ℹ) (pass|fail) \d+/)) {
    const g = (k) => num(output, new RegExp(`^(?:#|ℹ) ${k} (\\d+)`, 'm'));
    return counts(g('pass'), g('fail'), g('skipped') + g('todo'));
  }
  // cargo: "test result: FAILED. 38 passed; 3 failed; 0 ignored" (one per target)
  const cargo = [...output.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/g)];
  if (cargo.length) {
    return counts(...[1, 2, 3].map((i) => cargo.reduce((a, m) => a + Number(m[i]), 0)));
  }
  // mocha: "38 passing" / "3 failing"
  if ((l = last(/^\s*\d+ passing(?: \([^)]*\))?\s*$/))) {
    return counts(num(l, /(\d+) passing/), num(output, /^\s*(\d+) failing\s*$/m), num(output, /^\s*(\d+) pending\s*$/m));
  }
  // go: per-package "ok  pkg" / "FAIL pkg"
  const goOk = (output.match(/^ok\s+\S+/gm) || []).length;
  const goFail = (output.match(/^FAIL\s+\S+/gm) || []).length;
  if (goOk + goFail > 0) return { ...counts(goOk, goFail, 0), unit: 'packages' };
  return null;
}

function counts(passed, failed, skipped) {
  return { passed, failed, skipped, total: passed + failed + skipped, unit: 'tests' };
}

module.exports = { parseSummary, stripAnsi };
