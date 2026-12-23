'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

function dir() {
  return process.env.AGENT_RECEIPTS_STATE_DIR || process.env.CLAUDE_PLUGIN_DATA || process.env.PLUGIN_DATA ||
    path.join(os.tmpdir(), 'agent-receipts-state');
}
const file = (id, suffix = '') => path.join(dir(), `${String(id || 'default').replace(/[^\w.-]/g, '_')}${suffix}.json`);

function read(id) {
  try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; }
}
function write(id, state) {
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(file(id), JSON.stringify(state));
}

module.exports = { read, write, file, dir };
