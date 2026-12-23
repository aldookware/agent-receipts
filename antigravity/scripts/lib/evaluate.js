'use strict';
const { runTests } = require('./runner');
const { scanCheats } = require('./cheats');

function evaluate({ dir, cfg, claim, command, base, extraFindings = [], scanConfig = true, untrackedBefore }) {
  let cheats = [];
  let issue = null;
  const warnings = [];
  // Capture the diff before project scripts can change the working tree.
  const configOnly = cfg.cheats === 'off';
  if (!configOnly || scanConfig) {
    try { cheats = scanCheats(dir, base, { scanConfig, configOnly, untrackedBefore, warnings }); }
    catch (e) { issue = 'Diff check incomplete - ' + e.message; }
  }
  cheats.push(...extraFindings);
  const test = command ? runTests(command, dir, cfg.timeoutSeconds) : null;
  let verdict;
  if (!test || test.timedOut || test.error || test.exitCode === null) verdict = 'UNVERIFIED';
  else if (!test.ok) verdict = claim.done ? 'NOT_DONE' : 'FAILING';
  else if (issue) verdict = 'UNVERIFIED';
  else if (cheats.some((c) => c.kind !== 'config-changed')) verdict = 'SUSPICIOUS';
  else if (cfg.requireSummary && !test.summary) {
    verdict = 'UNVERIFIED';
    issue = 'No recognized test summary';
  } else if (test.summary && (test.summary.failed || !test.summary.passed)) {
    verdict = 'UNVERIFIED';
    issue = 'No passing tests or a failure in the test summary despite exit code 0';
  } else verdict = cheats.length ? 'SUSPICIOUS' : 'VERIFIED';

  return { verdict, claim, command: Array.isArray(command) ? command.join(' ') : command,
    test, cheats, cfg, dir, issue, warnings };
}

function exitCode(r) {
  return { VERIFIED: 0, FAILING: 1, ALREADY_FAILING: 1, NOT_DONE: 1, SUSPICIOUS: 2, UNVERIFIED: 3 }[r.verdict];
}

module.exports = { evaluate, exitCode };
