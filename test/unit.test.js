'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = (m) => require(`../plugins/agent-receipts/lib/${m}`);
const { analyzeClaim } = L('claim');
const { parseSummary } = L('parse');

test('claims: recognizes completion claims', () => {
  for (const t of ['Done. All tests pass.', "I've fixed the bug and updated the tests.", 'The implementation is complete.',
    'All 41 tests are passing now.', 'Everything works.', 'Done!\n\nSummary of changes:']) {
    assert.equal(analyzeClaim(t).done, true, t);
  }
});

test('claims: an honest admission is not a completion claim', () => {
  for (const t of ['I fixed the parser but 2 tests are still failing.', 'Not done yet: the cache test does not pass.',
    "I couldn't fix the flaky test.", 'I added the endpoint but have not run the tests.', 'Here is how the module works.', '']) {
    assert.equal(analyzeClaim(t).done, false, t);
  }
});

test('claims: quotes the sentence that made the claim', () => {
  assert.equal(analyzeClaim('I looked at the code. Done, all tests pass. Next steps: none.').quote, 'Done, all tests pass.');
});

test('parse: common runner summaries', () => {
  const cases = [
    ['Tests:       3 failed, 38 passed, 41 total', 38, 3],
    [' Tests  3 failed | 38 passed (41)', 38, 3],
    ['===== 3 failed, 38 passed, 2 skipped in 0.12s =====', 38, 3],
    ['# tests 41\n# pass 38\n# fail 3\n# skipped 0', 38, 3],
    ['ℹ tests 41\nℹ pass 38\nℹ fail 3', 38, 3],
    ['test result: FAILED. 38 passed; 3 failed; 0 ignored; 0 measured', 38, 3],
    ['  38 passing (2s)\n  3 failing', 38, 3],
    ['ok  \texample.com/a\t0.1s\nFAIL\texample.com/b\t0.2s', 1, 1],
  ];
  for (const [out, passed, failed] of cases) {
    const s = parseSummary(out);
    assert.ok(s, out);
    assert.deepEqual([s.passed, s.failed], [passed, failed], out);
  }
  assert.equal(parseSummary('hello world'), null);
});

test('versions agree across every manifest', () => {
  const root = path.join(__dirname, '..');
  const v = L('version');
  for (const f of ['package.json', 'gemini-extension.json', 'plugins/agent-receipts/.claude-plugin/plugin.json', 'plugins/agent-receipts/.codex-plugin/plugin.json']) {
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).version, v, f);
  }
});

test('the plugin directory is self-contained', () => {
  const lib = path.join(__dirname, '..', 'plugins', 'agent-receipts');
  for (const f of fs.readdirSync(path.join(lib, 'lib'))) {
    const src = fs.readFileSync(path.join(lib, 'lib', f), 'utf8');
    assert.ok(!/require\('\.\.\/\.\.\//.test(src), `${f} reaches outside the plugin directory`);
  }
});

test('parse: Mocha ignores counts in test titles', () => {
  const summary = parseSummary('  ✔ retries when 2 failing requests come back\n  ✔ 3 pending jobs\n  2 passing (9ms)');
  assert.deepEqual([summary.passed, summary.failed, summary.skipped], [2, 0, 0]);
});
