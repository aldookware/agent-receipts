'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// Fallback for setups without a plugin system: writes the hook entries
// straight into the agent's own config. Needs `agent-receipts` on PATH.
const AGENTS = {
  claude: { local: '.claude/settings.json', global: '.claude/settings.json', events: ['SessionStart', 'UserPromptSubmit', 'Stop'], timeout: 600 },
  codex: { local: '.codex/hooks.json', global: '.codex/hooks.json', events: ['SessionStart', 'UserPromptSubmit', 'Stop'], timeout: 600 },
  gemini: { local: '.gemini/settings.json', global: '.gemini/settings.json', events: ['SessionStart', 'BeforeAgent', 'AfterAgent'], timeout: 600000 },
  antigravity: { local: '.agents/hooks.json', global: '.gemini/config/hooks.json', events: ['SessionStart', 'PreInvocation', 'Stop'], timeout: 600, namedGroup: 'agent-receipts' },
};

function install(agent, { global = false, cwd = process.cwd() } = {}) {
  const a = AGENTS[agent];
  if (!a) throw new Error(`unknown agent "${agent}". Use one of: ${Object.keys(AGENTS).join(', ')}`);
  const file = path.join(global ? os.homedir() : cwd, global ? a.global : a.local);
  let json = {};
  if (fs.existsSync(file)) json = JSON.parse(fs.readFileSync(file, 'utf8'));
  let added = 0;
  if (a.namedGroup) {
    const group = (json[a.namedGroup] = json[a.namedGroup] || {});
    for (const ev of a.events) {
      const handlers = (group[ev] = group[ev] || []);
      if (JSON.stringify(handlers).includes('agent-receipts hook')) continue;
      handlers.push({ type: 'command', command: 'agent-receipts hook', timeout: ev === 'Stop' ? a.timeout : 30 });
      added++;
    }
  } else {
    json.hooks = json.hooks || {};
    for (const ev of a.events) {
      const groups = (json.hooks[ev] = json.hooks[ev] || []);
      if (JSON.stringify(groups).includes('agent-receipts hook')) continue;
      groups.push({ hooks: [{ type: 'command', command: 'agent-receipts hook', timeout: a.timeout }] });
      added++;
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
  return { file, added };
}

module.exports = { install, AGENTS };
