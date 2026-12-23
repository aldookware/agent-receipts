'use strict';
const fs = require('fs');
const path = require('path');

const FILE = '.agent-receipts.json';

const DEFAULTS = {
  enabled: true,
  testCommand: null,      // auto-detected when null
  timeoutSeconds: 300,
  maxRetries: 2,          // how many times a false "done" is sent back per prompt
  cheats: 'block',        // "block" | "warn" | "off"
  quiet: false,           // true: only show receipts that are not VERIFIED
  baseline: true,         // run the tests in the background before the agent starts, to know what was already failing
};

// The file's exact text, or null when there is none. Used to notice edits.
function loadRaw(dir) {
  try { return fs.readFileSync(path.join(dir, FILE), 'utf8'); } catch { return null; }
}

function parse(raw) {
  let user = {};
  if (raw !== null && raw !== undefined) {
    try { user = JSON.parse(raw); }
    catch (e) { throw new Error(`${FILE} is not valid JSON: ${e.message}`); }
  }
  const cfg = { ...DEFAULTS, ...user };
  if (process.env.AGENT_RECEIPTS_BASELINE === 'off') cfg.baseline = false;
  return cfg;
}

const load = (dir) => parse(loadRaw(dir));

module.exports = { load, loadRaw, parse, DEFAULTS, FILE };
