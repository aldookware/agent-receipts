'use strict';
const fs = require('fs');
const { analyzeClaim } = require('./lib/claim');
const { evaluate, exitCode } = require('./lib/evaluate');
const { toJSON } = require('./lib/receipt');
const { pythonCommand } = require('./lib/detect');
const { git } = require('./lib/git');

const commands = new Map([
  ['node', [process.execPath, '--test']], ['npm', ['npm', 'test']],
  ['pnpm', ['pnpm', 'test']], ['yarn', ['yarn', 'test']], ['bun', ['bun', 'run', 'test']],
  ['pytest', [pythonCommand(), '-m', 'pytest', '-q']], ['cargo', ['cargo', 'test']],
  ['go', ['go', 'test', './...']], ['make', ['make', 'test']],
]);

function main() {
  const [runner, ref] = process.argv.slice(2);
  const command = commands.get(runner);
  const dir = process.cwd();
  if (!command || !ref || process.argv.length !== 4) throw new Error('Expected a supported runner and Git base');
  const base = git(dir, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'])?.trim();
  if (!base) throw new Error('Git comparison base unavailable');
  const claim = analyzeClaim(fs.readFileSync(0, 'utf8'));
  const cfg = { timeoutSeconds: 300, requireSummary: true };
  const r = evaluate({ dir, cfg, claim, command, base, scanConfig: false });
  if (runner === 'node') r.command = 'node --test';
  console.log(JSON.stringify({ base, ...toJSON(r) }, null, 2));
  return exitCode(r);
}

try { process.exitCode = main(); }
catch (e) {
  console.log(JSON.stringify({ verdict: 'UNVERIFIED', issue: e.message }));
  process.exitCode = 3;
}
