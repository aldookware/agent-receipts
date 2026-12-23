'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LABEL } = require('./receipt');

// Every receipt is appended to one file on this machine, so they can be
// counted later. Nothing here is sent anywhere.
const home = () => process.env.AGENT_RECEIPTS_HOME || path.join(os.homedir(), '.agent-receipts');
const file = () => path.join(home(), 'history.jsonl');

function append(entry) {
  try {
    fs.mkdirSync(home(), { recursive: true });
    fs.appendFileSync(file(), `${JSON.stringify(entry)}\n`);
  } catch { /* history is a convenience, never a reason to fail */ }
}

function read({ days = null, project = null } = {}) {
  let lines = [];
  try { lines = fs.readFileSync(file(), 'utf8').split('\n'); } catch { return []; }
  const since = days ? Date.now() - days * 86400000 : 0;
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (Date.parse(e.ts) >= since && (!project || e.project === project)) out.push(e);
    } catch { /* skip a damaged line */ }
  }
  return out;
}

// One turn can produce several receipts (the agent is sent back and tries
// again). Counting is done per turn, not per receipt.
function turns(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = `${e.session}#${e.turn}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  return [...map.values()].map((list) => ({
    first: list[0],
    last: list[list.length - 1],
    model: list[0].model || list[0].agent || 'unknown',
    claimedDone: list.some((e) => e.claimedDone),
    falseDone: list.some((e) => e.verdict === 'NOT_DONE'),
    shortcut: list.some((e) => e.verdict === 'SUSPICIOUS'),
  }));
}

function stats(entries) {
  const t = turns(entries);
  const s = {
    turns: t.length,
    verified: t.filter((x) => x.first.verdict === 'VERIFIED').length,
    claimedDone: t.filter((x) => x.claimedDone).length,
    falseDone: t.filter((x) => x.falseDone).length,
    fixedAfter: t.filter((x) => x.falseDone && x.last.verdict === 'VERIFIED').length,
    shortcuts: t.filter((x) => x.shortcut).length,
    alreadyFailing: t.filter((x) => x.last.verdict === 'ALREADY_FAILING').length,
    byModel: {},
  };
  for (const x of t) {
    const m = (s.byModel[x.model] = s.byModel[x.model] || { claimedDone: 0, falseDone: 0 });
    if (x.claimedDone) m.claimedDone++;
    if (x.falseDone) m.falseDone++;
  }
  return s;
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a');

function renderStats(s, { days, scope }) {
  const row = (k, v, extra = '') => `${(k + ':').padEnd(22)}${String(v).padStart(4)}${extra ? `   ${extra}` : ''}`;
  const out = [`AGENT RECEIPTS · last ${days} days · ${scope}`];
  if (!s.turns) return `${out[0]}\nNo receipts yet. They are recorded each time the agent finishes a turn that changed code.`;
  out.push(row('Turns checked', s.turns));
  out.push(row('Verified first time', s.verified));
  out.push(row('False "done" caught', s.falseDone, s.falseDone ? `(${s.fixedAfter} fixed after being sent back)` : ''));
  out.push(row('Shortcuts caught', s.shortcuts, s.shortcuts ? '(tests skipped, deleted or weakened)' : ''));
  out.push(row('Already failing', s.alreadyFailing, s.alreadyFailing ? '(failing before the turn started)' : ''));
  out.push(row('False "done" rate', pct(s.falseDone, s.claimedDone), `(${s.falseDone} of ${s.claimedDone} "done" claims)`));
  const models = Object.entries(s.byModel).filter(([, m]) => m.claimedDone);
  if (models.length > 1 || (models.length === 1 && models[0][0] !== 'unknown')) {
    out.push('By model:');
    for (const [name, m] of models.sort((a, b) => b[1].claimedDone - a[1].claimedDone)) {
      out.push(`  ${name.padEnd(28)} ${m.falseDone} of ${m.claimedDone} false`);
    }
  }
  return out.join('\n');
}

function renderLog(entries) {
  if (!entries.length) return 'No receipts yet.';
  return entries.map((e) => {
    const when = e.ts.slice(0, 16).replace('T', ' ');
    const result = e.failed !== null && e.failed !== undefined && e.total ? `${e.total - e.failed}/${e.total} passed` : (e.ok === null ? 'not run' : (e.ok ? 'passed' : 'failed'));
    return `${when}  ${LABEL[e.verdict].padEnd(15)}  ${result.padEnd(14)}  ${e.claimed ? `"${e.claimed.slice(0, 60)}"` : '-'}`;
  }).join('\n');
}

module.exports = { append, read, turns, stats, renderStats, renderLog, file };
