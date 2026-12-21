'use strict';
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

function root(cwd) {
  const out = git(cwd, ['rev-parse', '--show-toplevel']);
  return out ? out.trim() : null;
}

function head(cwd) {
  const out = git(cwd, ['rev-parse', '--verify', '-q', 'HEAD']);
  return out ? out.trim() : null;
}

// A hash of everything that makes up the current state of the code:
// the commit, tracked changes, and untracked files. Null outside a git repo.
function fingerprint(cwd) {
  cwd = root(cwd);
  if (!cwd) return null;
  const h = crypto.createHash('sha1');
  const base = head(cwd);
  h.update(String(base));
  h.update(git(cwd, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', base || EMPTY_TREE, '--']) || '');
  const untracked = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']) || '';
  for (const rel of untracked.split('\0').filter(Boolean).slice(0, 5000)) {
    h.update(rel);
    try {
      const st = fs.statSync(path.join(cwd, rel));
      h.update(`${st.size}:${st.mtimeMs}`);
    } catch { /* file vanished */ }
  }
  return h.digest('hex');
}

function dirty(cwd) {
  const out = git(cwd, ['status', '--porcelain']);
  return out === null ? null : out.trim() !== '';
}

module.exports = { dirty, git, root, head, fingerprint, EMPTY_TREE };
