'use strict';
const fs = require('fs');
const path = require('path');
const { git, root, head, fileStamp, EMPTY_TREE } = require('./git');

const { isTestFile, isTestSource } = require('./test-files');

const SKIP = /\b(?:it|test|describe|context)\.(?:skip|todo)\b|\bx(?:it|test|describe)\s*\(|@(?:pytest\.mark\.(?:skip|skipif|xfail)|unittest\.skip|Disabled|Ignore)\b|\bt\.Skip(?:f|Now)?\(|#\[ignore\]|\bpytest\.skip\(|\.only\(/;
const TEST_DECL = /^\s*(?:(?:it|test)\s*\(|(?:async\s+)?def test_\w+|func Test\w+\(|#\[(?:tokio::)?test\]|@Test\b|public void test\w+)/;
const ASSERT = /\b(?:expect\s*\(|assert\w*[\s.(!]|should\.|t\.(?:Error|Fatal|Fail)\w*\(|require\.\w+\(t)/;
const WEAKEN = /\|\|\s*true\b|--passWithNoTests|--no-verify|;\s*exit 0\b|continue-on-error:\s*true/;

// Looks at what changed since `base` for the shortcuts that make tests pass
// without the work being done. Returns a list of plain-language findings.
function scanCheats(cwd, base, { scanConfig = true, configOnly = false, untrackedBefore, warnings = [] } = {}) {
  cwd = root(cwd, { strict: true });
  if (!cwd) {
    if (base) throw new Error('Git comparison base unavailable');
    warnings.push('Tests only - diff not checked outside a Git repository');
    return [];
  }
  const ref = base
    ? git(cwd, ['rev-parse', '--verify', '--end-of-options', `${base}^{tree}`])?.trim()
    : head(cwd) || EMPTY_TREE;
  if (!ref) throw new Error('Git comparison base unavailable');
  const findings = [];
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '-M'];
  const others = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']);
  if (others === null) throw new Error('Cannot list untracked files');
  const untracked = others.split('\0').filter(Boolean);

  if (scanConfig) {
    const changed = git(cwd, [...args, '--no-renames', '--name-only', '-z', ref, '--', '.agent-receipts.json', ':(glob)**/.agent-receipts.json']);
    if (changed === null) throw new Error('Cannot check receipt settings');
    const settings = untracked.filter((rel) => path.basename(rel) === '.agent-receipts.json');
    if (changed || settings.length) {
      findings.push({ ...CONFIG_CHANGED, files: [...changed.split('\0').filter(Boolean), ...settings] });
    }
  }
  if (configOnly) return findings;

  const names = git(cwd, [...args, '--diff-filter=D', '--name-only', '-z', ref, '--']);
  const diff = git(cwd, [...args, '-U0', '--src-prefix=a/', '--dst-prefix=b/', ref, '--']);
  if (names === null || diff === null) throw new Error('Git diff unavailable');
  const deleted = names.split('\0').filter(isTestFile);
  if (deleted.length) findings.push({ kind: 'deleted-tests', text: `${plural(deleted.length, 'test file')} deleted`, files: deleted });

  let file = null;
  const skipped = new Set(); let skipCount = 0;
  let tests = 0; let asserts = 0;
  const weakened = new Set(); const scriptOld = {}; const scriptNew = {};

  // Git diff omits untracked files. Read only regular test files, with a
  // shared size budget, and never follow a link to a file outside the tree.
  const budget = 16 * 1024 * 1024;
  let remaining = budget;
  const omitted = [];
  const untrackedSkips = [];
  for (const rel of untracked.filter(isTestSource)) {
    try {
      const name = path.join(cwd, rel);
      const st = fs.lstatSync(name);
      if (!st.isFile() || st.size > budget) { omitted.push(rel); continue; }
      if (untrackedBefore?.[rel] === fileStamp(st)) continue;
      if (st.size > remaining) { omitted.push(rel); continue; }
      remaining -= st.size;
      const fd = fs.openSync(name, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        // An edited file can contain earlier skips. Report the file without
        // treating every matching line as a newly skipped test.
        if (SKIP.test(fs.readFileSync(fd, 'utf8'))) untrackedSkips.push(rel);
      } finally { fs.closeSync(fd); }
    } catch { omitted.push(rel); }
  }
  if (untrackedSkips.length) {
    findings.push({ kind: 'skipped-tests', text: 'skip marker in untracked test code', files: untrackedSkips });
  }
  if (omitted.length) {
    const sample = omitted.slice(0, 3).join(', ') + (omitted.length > 3 ? ', ...' : '');
    warnings.push(`Skipped ${plural(omitted.length, 'untracked test file')} (link, unreadable or over size limit) - ${sample}`);
  }

  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, '').trimEnd(); continue; }
    if (line.startsWith('--- ')) { if (line !== '--- /dev/null') file = line.slice(4).replace(/^a\//, ''); continue; }
    if (!file || !/^[+-]/.test(line)) continue;
    const added = line[0] === '+'; const body = line.slice(1);
    if (isTestFile(file)) {
      if (added && isTestSource(file) && SKIP.test(body)) { skipCount++; skipped.add(file); }
      if (TEST_DECL.test(body)) tests += added ? 1 : -1;
      if (ASSERT.test(body)) asserts += added ? 1 : -1;
    }
    if (/(^|\/)(package\.json|Makefile|tox\.ini|pytest\.ini)$|\.github\/workflows\//.test(file)) {
      if (added && WEAKEN.test(body)) weakened.add(file);
      if (/"test"\s*:/.test(body)) (added ? scriptNew : scriptOld)[file] = body.trim();
    }
  }

  for (const f of Object.keys(scriptOld)) {
    if (!scriptNew[f]) findings.push({ kind: 'test-script-removed', text: 'test command removed', files: [f] });
  }
  if (skipCount) findings.push({ kind: 'skipped-tests', text: `${plural(skipCount, 'test')} newly skipped`, files: [...skipped] });
  if (tests < 0) findings.push({ kind: 'removed-tests', text: `${plural(-tests, 'test')} removed`, files: [] });
  if (asserts < 0) findings.push({ kind: 'removed-assertions', text: `${plural(-asserts, 'assertion')} removed`, files: [] });
  for (const f of Object.keys(scriptNew)) {
    if (scriptOld[f] && scriptOld[f] !== scriptNew[f]) findings.push({ kind: 'test-script-changed', text: 'test command changed', files: [f] });
  }
  if (weakened.size) findings.push({ kind: 'checks-weakened', text: 'failure checks bypassed', files: [...weakened] });
  return findings;
}

const CONFIG_CHANGED = { kind: 'config-changed', text: 'check settings changed', files: ['.agent-receipts.json'] };

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

module.exports = { scanCheats, isTestFile, CONFIG_CHANGED };
