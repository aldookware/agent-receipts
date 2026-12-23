'use strict';
const fs = require('fs');
const path = require('path');

const has = (dir, f) => fs.existsSync(path.join(dir, f));
const read = (dir, f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };

// Prefer the first interpreter on PATH so a virtual environment wins over
// the system installation. Never rerun a failing suite with another Python.
function pythonCommand() {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of ['python', 'python3']) {
      const file = path.join(dir, process.platform === 'win32' ? name + '.exe' : name);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return name;
      } catch { /* continue searching PATH */ }
    }
  }
  return 'python3';
}

// Returns the command that runs this project's tests, or null.
function detectTestCommand(dir) {
  if (has(dir, 'package.json')) {
    let pkg = {};
    try { pkg = JSON.parse(read(dir, 'package.json')); } catch { /* ignore */ }
    const script = pkg.scripts && pkg.scripts.test;
    if (script && !/no test specified/i.test(script)) {
      if (has(dir, 'pnpm-lock.yaml')) return 'pnpm test';
      if (has(dir, 'yarn.lock')) return 'yarn test';
      if (has(dir, 'bun.lockb') || has(dir, 'bun.lock')) return 'bun run test';
      return 'npm test';
    }
  }
  if (has(dir, 'pytest.ini') || has(dir, 'conftest.py') || has(dir, 'tox.ini') ||
      /\[tool\.pytest/.test(read(dir, 'pyproject.toml')) ||
      (has(dir, 'tests') && (has(dir, 'pyproject.toml') || has(dir, 'setup.py') || has(dir, 'requirements.txt')))) {
    return pythonCommand() + ' -m pytest -q';
  }
  if (has(dir, 'Cargo.toml')) return 'cargo test';
  if (has(dir, 'go.mod')) return 'go test ./...';
  if (/^test:/m.test(read(dir, 'Makefile'))) return 'make test';
  return null;
}

module.exports = { detectTestCommand, pythonCommand };
