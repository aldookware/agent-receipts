#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');

// Keeps the self-contained Antigravity plugin package (antigravity/) synced
// with the shared core in plugins/agent-receipts/.
const root = path.join(__dirname, '..');
const srcCli = path.join(root, 'plugins', 'agent-receipts', 'cli', 'agent-receipts.js');
const srcLib = path.join(root, 'plugins', 'agent-receipts', 'lib');
const dstScripts = path.join(root, 'antigravity', 'scripts');
const dstLib = path.join(dstScripts, 'lib');

fs.mkdirSync(dstLib, { recursive: true });

const cliSource = fs.readFileSync(srcCli, 'utf8').replace(/require\('\.\.\/lib\//g, "require('./lib/");
const dstCli = path.join(dstScripts, 'agent-receipts.js');
fs.writeFileSync(dstCli, cliSource);
fs.chmodSync(dstCli, 0o755);

const srcFiles = new Set(fs.readdirSync(srcLib).filter((f) => f.endsWith('.js')));
for (const existing of fs.readdirSync(dstLib)) {
  if (!srcFiles.has(existing)) fs.rmSync(path.join(dstLib, existing));
}
for (const f of srcFiles) {
  fs.copyFileSync(path.join(srcLib, f), path.join(dstLib, f));
}

fs.copyFileSync(path.join(root, 'LICENSE'), path.join(root, 'antigravity', 'LICENSE'));
console.log(`Synced ${srcFiles.size} library files + CLI into antigravity/scripts/`);
