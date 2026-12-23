'use strict';
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isTestSource } = require('./test-files');

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

function root(cwd, { strict = false } = {}) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
  });
  if (r.status === 0) return r.stdout.trim();
  // Only an ordinary non-repository can fall back to tests alone.
  if (strict && !/^fatal: not a git repository/m.test(r.stderr || '')) {
    throw new Error('Git working tree unavailable');
  }
  return null;
}

function fileStamp(st) {
  return `${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
}

function head(cwd) {
  const out = git(cwd, ['rev-parse', '--verify', '-q', 'HEAD']);
  return out ? out.trim() : null;
}

// A hash of everything that makes up the current state of the code:
// the commit, tracked changes, and untracked files. Null outside a git repo.
function fingerprint(cwd, untrackedBefore) {
  cwd = root(cwd);
  if (!cwd) return null;
  const h = crypto.createHash('sha1');
  const base = head(cwd);
  h.update(String(base));
  h.update(git(cwd, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', base || EMPTY_TREE, '--']) || '');
  const untracked = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']) || '';
  // Keep the usual metadata budget, but include every test source that
  // the skip scan will consider, even in a directory with many fixtures.
  let seen = 0;
  for (const rel of untracked.split('\0').filter(Boolean)) {
    const test = isTestSource(rel);
    if (++seen > 5000 && !test) continue;
    h.update(rel);
    try {
      const stamp = fileStamp(fs.lstatSync(path.join(cwd, rel)));
      h.update(stamp);
      if (test && untrackedBefore) untrackedBefore[rel] = stamp;
    } catch { /* file vanished */ }
  }
  return h.digest('hex');
}

function dirty(cwd) {
  const out = git(cwd, ['status', '--porcelain']);
  return out === null ? null : out.trim() !== '';
}

module.exports = { dirty, git, root, head, fingerprint, fileStamp, EMPTY_TREE };
