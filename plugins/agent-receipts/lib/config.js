'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  enabled: true,
  testCommand: null,      // auto-detected when null
  timeoutSeconds: 300,
  maxRetries: 2,          // how many times a false "done" is sent back per prompt
  cheats: 'block',        // "block" | "warn" | "off"
  quiet: false,           // true: only show receipts that are not VERIFIED
};

function load(dir) {
  const file = path.join(dir, '.agent-receipts.json');
  let user = {};
  if (fs.existsSync(file)) {
    try { user = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { throw new Error(`.agent-receipts.json is not valid JSON: ${e.message}`); }
  }
  return { ...DEFAULTS, ...user };
}

module.exports = { load, DEFAULTS };
