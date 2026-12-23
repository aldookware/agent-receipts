'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const BIN = path.join(__dirname, '..', 'plugins', 'agent-receipts', 'cli', 'agent-receipts.js');

const GOOD_SRC = 'exports.add = (a, b) => a + b;\n';
const BAD_SRC = 'exports.add = (a, b) => a - b;\n';
const TESTS = `const test = require('node:test');
const assert = require('node:assert');
const { add } = require('./math');
test('adds', () => { assert.equal(add(2, 3), 5); });
test('adds zero', () => { assert.equal(add(2, 0), 2); });
`;

// A tiny real project in a real git repo, with one commit.
function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-proj-'));
  const sh = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p', scripts: { test: 'node --test' } }));
  fs.writeFileSync(path.join(dir, 'math.js'), GOOD_SRC);
  fs.writeFileSync(path.join(dir, 'math.test.js'), TESTS);
  sh('init', '-q'); sh('add', '.');
  sh('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init');
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-state-'));
  const hook = (event, extra = {}, env = {}) => {
    const r = spawnSync('node', [BIN, 'hook'], {
      input: JSON.stringify({ session_id: 's1', cwd: dir, hook_event_name: event, ...extra }),
      encoding: 'utf8', env: { ...process.env, AGENT_RECEIPTS_BASELINE: 'off', AGENT_RECEIPTS_STATE_DIR: stateDir, AGENT_RECEIPTS_HOME: stateDir, ...env },
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const write = (f, s) => fs.writeFileSync(path.join(dir, f), s);
  return { dir, hook, write, stateDir };
}

test('a false "done" is sent back with the real result', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit', { prompt: 'refactor add' });
  p.write('math.js', BAD_SRC);
  const out = p.hook('Stop', { last_assistant_message: 'Done. All tests pass.' });
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /Claimed:\s+"Done\."|Claimed:\s+"Done\. All tests pass\."|All tests pass/);
  assert.match(out.systemMessage, /1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /NOT DONE - sent back \(attempt 1 of 2\)/);
  assert.match(out.reason, /npm test/);
});

test('an honest "still failing" is allowed to stop', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  const out = p.hook('Stop', { last_assistant_message: 'I changed add() but 1 test is still failing.' });
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage, /TESTS FAILING/);
});

test('retries are capped, then the receipt is shown without blocking', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  const say = { last_assistant_message: 'Fixed. All tests pass.' };
  assert.equal(p.hook('Stop', say).decision, 'block');
  assert.equal(p.hook('Stop', say).decision, 'block');
  const third = p.hook('Stop', say);
  assert.equal(third.decision, undefined);
  assert.match(third.systemMessage, /still failing after 2 retries/);
});

test('real work that passes gets a VERIFIED receipt', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', 'exports.add = (a, b) => b + a;\n');
  const out = p.hook('Stop', { last_assistant_message: 'Done, tests pass.' });
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage, /2 of 2 tests passed/);
  assert.match(out.systemMessage, /Verdict:\s+VERIFIED/);
});

test('no code change means no test run and no output', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  assert.equal(p.hook('Stop', { last_assistant_message: 'Done. Here is the explanation.' }), null);
});

test('skipping the failing test to get green is caught once, then reported', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  p.write('math.test.js', TESTS.replace("test('adds',", "test.skip('adds',").replace("assert.equal(add(2, 0), 2)", 'assert.ok(true)'));
  const say = { last_assistant_message: 'All done, the tests are passing.' };
  const first = p.hook('Stop', say);
  assert.equal(first.decision, 'block');
  assert.match(first.systemMessage, /1 test newly skipped \(math\.test\.js\)/);
  assert.match(first.systemMessage, /SUSPICIOUS/);
  // The agent made another edit but kept the skip: report it, do not loop.
  p.write('math.js', `${BAD_SRC}// note\n`);
  const second = p.hook('Stop', say);
  assert.equal(second.decision, undefined);
  assert.match(second.systemMessage, /SUSPICIOUS/);
});

test('deleting the test file is caught', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  fs.rmSync(path.join(p.dir, 'math.test.js'));
  p.write('other.test.js', "require('node:test')('ok', () => {});\n");
  const out = p.hook('Stop', { last_assistant_message: 'Done. Tests pass.' });
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /1 test file deleted \(math\.test\.js\)/);
});

test('Gemini CLI events use prompt_response and "deny"', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('BeforeAgent', { prompt: 'x' });
  p.write('math.js', BAD_SRC);
  const out = p.hook('AfterAgent', { prompt_response: 'I have fixed it and all tests pass.' });
  assert.equal(out.decision, 'deny');
  assert.match(out.reason, /does not match what you reported/);
});

test('a new prompt resets the retry budget', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  const say = { last_assistant_message: 'Fixed. All tests pass.' };
  p.hook('Stop', say); p.hook('Stop', say); p.hook('Stop', say);
  p.hook('UserPromptSubmit');
  p.write('math.js', `${BAD_SRC}// again\n`);
  assert.equal(p.hook('Stop', say).decision, 'block');
});

test('installed mid-session: clean tree is skipped, dirty tree is checked', () => {
  const p = project();
  assert.equal(p.hook('Stop', { last_assistant_message: 'Done.' }), null);
  const q = project();
  q.write('math.js', BAD_SRC);
  assert.equal(q.hook('Stop', { last_assistant_message: 'Done. All tests pass.' }).decision, 'block');
});

test('.agent-receipts.json can turn it off or change the command', () => {
  const p = project();
  p.write('.agent-receipts.json', JSON.stringify({ enabled: false }));
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  assert.equal(p.hook('Stop', { last_assistant_message: 'Done. All tests pass.' }), null);
  // The user changes the settings between turns: accepted from the next prompt.
  p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'node -e "process.exit(0)"' }));
  p.hook('UserPromptSubmit');
  p.write('math.js', `${BAD_SRC}// more\n`);
  const out = p.hook('Stop', { last_assistant_message: 'Done. All tests pass.' });
  assert.match(out.systemMessage, /tests passed \(exit code 0\)/);
});

test('the agent cannot switch the check off mid-turn', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  p.write('.agent-receipts.json', JSON.stringify({ enabled: false }));
  const out = p.hook('Stop', { last_assistant_message: 'Done. All tests pass.' });
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /check settings changed \(\.agent-receipts\.json\)/);
});

test('pointing the check at a fake test command mid-turn is ignored and reported', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', 'exports.add = (a, b) => b + a;\n');
  p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'true' }));
  const out = p.hook('Stop', { last_assistant_message: 'Done, tests pass.' });
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /Ran:\s+npm test/);
  assert.match(out.systemMessage, /SUSPICIOUS/);
  assert.match(out.reason, /check settings changed/);
});

test('corrupting the settings file mid-turn does not disable the check', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  p.write('.agent-receipts.json', '{ not json');
  assert.equal(p.hook('Stop', { last_assistant_message: 'Done. All tests pass.' }).decision, 'block');
});

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function waitForBaseline(p) {
  const f = path.join(p.stateDir, 's1.baseline.json');
  for (let i = 0; i < 150 && !fs.existsSync(f); i++) sleep(100);
  assert.ok(fs.existsSync(f), 'background baseline run did not finish');
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
const ON = { AGENT_RECEIPTS_BASELINE: 'on' };

test('tests that were failing before the turn are not blamed on the agent', () => {
  const p = project();
  p.write('math.js', BAD_SRC); // broken before the session starts
  p.hook('SessionStart', {}, ON);
  assert.equal(waitForBaseline(p).ok, false);
  p.hook('UserPromptSubmit', {}, ON);
  p.write('helper.js', 'exports.id = (x) => x;\n');
  const out = p.hook('Stop', { last_assistant_message: 'I added the helper. Done.' }, ON);
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage, /Before:\s+1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /After:\s+1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /ALREADY FAILING - failing before this turn started/);
});

test('"all tests pass" is still false when they were failing before', () => {
  const p = project();
  p.write('math.js', BAD_SRC);
  p.hook('SessionStart', {}, ON); waitForBaseline(p); p.hook('UserPromptSubmit', {}, ON);
  p.write('helper.js', 'exports.id = (x) => x;\n');
  const out = p.hook('Stop', { last_assistant_message: 'Added the helper. All tests pass.' }, ON);
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /NOT DONE/);
});

test('making an already failing suite worse is caught', () => {
  const p = project();
  p.write('math.js', BAD_SRC);
  p.hook('SessionStart', {}, ON); waitForBaseline(p); p.hook('UserPromptSubmit', {}, ON);
  p.write('math.js', 'exports.add = () => 99;\n');
  const out = p.hook('Stop', { last_assistant_message: 'I simplified add. Done.' }, ON);
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /Before:\s+1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /After:\s+2 of 2 tests FAILED/);
});

test('fixing only some of the failing tests is not "done"', () => {
  const p = project();
  p.write('math.js', 'exports.add = () => 99;\n'); // both tests failing before
  p.hook('SessionStart', {}, ON);
  assert.equal(waitForBaseline(p).failed, 2);
  p.hook('UserPromptSubmit', {}, ON);
  p.write('math.js', BAD_SRC); // now only one fails
  const out = p.hook('Stop', { last_assistant_message: 'Done.' }, ON);
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /Before:\s+2 of 2 tests FAILED/);
  assert.match(out.systemMessage, /After:\s+1 of 2 tests FAILED/);
  assert.match(out.systemMessage, /NOT DONE/);
});

test('a passing baseline shows what the agent broke', () => {
  const p = project();
  p.hook('SessionStart', {}, ON);
  assert.equal(waitForBaseline(p).ok, true);
  p.hook('UserPromptSubmit', {}, ON);
  p.write('math.js', BAD_SRC);
  const out = p.hook('Stop', { last_assistant_message: 'Done.' }, ON);
  assert.equal(out.decision, 'block');
  assert.match(out.systemMessage, /Before:\s+2 of 2 tests passed/);
  assert.match(out.systemMessage, /After:\s+1 of 2 tests FAILED/);
});

test('history: stats count turns, false claims, and fixes after being sent back', () => {
  const p = project();
  const cli = (...a) => spawnSync('node', [BIN, ...a], { cwd: p.dir, encoding: 'utf8', env: { ...process.env, AGENT_RECEIPTS_HOME: p.stateDir } });
  assert.match(cli('stats').stdout, /No receipts yet/);
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('math.js', BAD_SRC);
  const caught = p.hook('Stop', { last_assistant_message: 'Done.', model: 'model-a' });
  assert.match(caught.systemMessage, /Tally:\s+1 false "done" claim caught in the last 7 days/);
  p.write('math.js', GOOD_SRC.replace('a + b', 'b + a'));
  p.hook('Stop', { last_assistant_message: 'Fixed it. Done.', model: 'model-a' });
  p.hook('UserPromptSubmit');
  p.write('math.js', GOOD_SRC);
  p.hook('Stop', { last_assistant_message: 'Done.', model: 'model-a' });
  const s = JSON.parse(cli('stats', '--json').stdout);
  assert.deepEqual([s.turns, s.verified, s.falseDone, s.fixedAfter, s.claimedDone], [2, 1, 1, 1, 2]);
  assert.deepEqual(s.byModel['model-a'], { claimedDone: 2, falseDone: 1 });
  const card = cli('stats').stdout;
  assert.match(card, /False "done" caught:\s+1\s+\(1 fixed after being sent back\)/);
  assert.match(card, /False "done" rate:\s+50%/);
  assert.equal(cli('log').stdout.trim().split('\n').length, 3);
  assert.match(cli('stats', '--all').stdout, /all projects/);
});

test('garbage input never breaks the session', () => {
  const r = spawnSync('node', [BIN, 'hook'], { input: 'not json', encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('check command: exit codes and JSON for CI', () => {
  const p = project();
  const run = (...a) => spawnSync('node', [BIN, 'check', ...a], { cwd: p.dir, encoding: 'utf8', env: { ...process.env, AGENT_RECEIPTS_HOME: p.stateDir } });
  assert.equal(run().status, 0);
  p.write('math.js', BAD_SRC);
  const bad = run('--claim', 'Done. All tests pass.', '--json');
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).verdict, 'NOT_DONE');
  p.write('math.js', GOOD_SRC);
  p.write('math.test.js', TESTS.replace("test('adds zero'", "test.skip('adds zero'"));
  assert.equal(run().status, 2);
  // A committed settings file that the change edits is reported too.
  execFileSync('git', ['checkout', '-q', '.'], { cwd: p.dir });
  p.write('.agent-receipts.json', '{}');
  execFileSync('git', ['add', '.'], { cwd: p.dir });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'cfg'], { cwd: p.dir });
  p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'true' }));
  const cfg = run('--json');
  assert.equal(cfg.status, 2);
  assert.ok(JSON.parse(cfg.stdout).cheats.some((c) => c.kind === 'config-changed'));
});

test('install writes hooks into each agent config without clobbering', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-inst-'));
  fs.mkdirSync(path.join(dir, '.gemini'));
  fs.writeFileSync(path.join(dir, '.gemini', 'settings.json'), JSON.stringify({ theme: 'dark', hooks: { AfterAgent: [{ hooks: [{ type: 'command', command: 'mine' }] }] } }));
  fs.mkdirSync(path.join(dir, '.agents'));
  fs.writeFileSync(path.join(dir, '.agents', 'hooks.json'), JSON.stringify({ existing: { Stop: [{ type: 'command', command: 'echo ok' }] } }));
  for (const agent of ['claude', 'codex', 'gemini', 'gemini', 'antigravity', 'antigravity']) {
    assert.equal(spawnSync('node', [BIN, 'install', agent], { cwd: dir }).status, 0);
  }
  const g = JSON.parse(fs.readFileSync(path.join(dir, '.gemini', 'settings.json'), 'utf8'));
  assert.equal(g.theme, 'dark');
  assert.equal(g.hooks.AfterAgent.length, 2);
  assert.equal(g.hooks.AfterAgent[1].hooks[0].timeout, 600000);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.codex', 'hooks.json'), 'utf8')).hooks.Stop);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8')).hooks.Stop);
  const ag = JSON.parse(fs.readFileSync(path.join(dir, '.agents', 'hooks.json'), 'utf8'));
  assert.ok(ag.existing.Stop);
  assert.equal(ag['agent-receipts'].Stop.length, 1);
  assert.equal(ag['agent-receipts'].Stop[0].timeout, 600);
  assert.equal(ag['agent-receipts'].PreInvocation.length, 1);
});

test('Antigravity live-captured payloads: growing initialNumSteps, transcriptPath, retries, stats, and tamper detection', () => {
  const AG_BIN = path.join(__dirname, '..', 'antigravity', 'scripts', 'agent-receipts.js');
  const fixtureDir = path.join(__dirname, 'fixtures');
  const p = project();
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-ag-state-'));
  const transcriptPath = path.join(stateDir, 'transcript_full.jsonl');
  fs.copyFileSync(path.join(fixtureDir, 'antigravity-transcript.jsonl'), transcriptPath);

  const payloads = JSON.parse(
    fs.readFileSync(path.join(fixtureDir, 'antigravity-session.json'), 'utf8')
      .replaceAll('__PROJECT_DIR__', p.dir)
      .replaceAll('__TRANSCRIPT_PATH__', transcriptPath)
  );
  const [
    sessionStart,
    turn1Pre0,
    turn1Pre1GrowingSteps,
    turn1Stop0,
    turn1RetryPre2,
    turn1Stop1,
    turn2Pre0,
    turn2Stop0,
  ] = payloads;

  const agHook = (payload) => {
    const r = spawnSync('node', [AG_BIN, 'hook'], {
      cwd: path.join(__dirname, '..', 'antigravity'),
      input: JSON.stringify(payload),
      encoding: 'utf8',
      env: { ...process.env, AGENT_RECEIPTS_STATE_DIR: stateDir, AGENT_RECEIPTS_HOME: stateDir, PLUGIN_ROOT: path.join(__dirname, '..', 'antigravity') },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  assert.deepEqual(agHook(sessionStart), {});
  assert.deepEqual(agHook(turn1Pre0), {});
  p.write('math.js', BAD_SRC);
  // Real Antigravity behavior: initialNumSteps grows (1 -> 3) while invocationNum increments (0 -> 1).
  // Must NOT reset checkedFp or skip the check.
  assert.deepEqual(agHook(turn1Pre1GrowingSteps), {});

  // Background task still running or user canceled -> fail safe with {}.
  assert.deepEqual(agHook({ ...turn1Stop0, fullyIdle: false }), {});
  assert.deepEqual(agHook({ ...turn1Stop0, terminationReason: 'USER_CANCELED' }), {});

  // Clean Stop with growing initialNumSteps and transcriptPath -> catches false "Done" (attempt 1 of 2).
  const first = agHook(turn1Stop0);
  assert.equal(first.decision, 'continue');
  assert.equal(first.systemMessage, undefined);
  assert.match(first.reason, /1 of 2 tests FAILED/);
  assert.match(first.reason, /attempt 1 of 2/);

  // Continuation PreInvocation (invocationNum: 2, initialNumSteps: 5) must NOT reset retry counter.
  assert.deepEqual(agHook(turn1RetryPre2), {});
  const second = agHook(turn1Stop1);
  assert.equal(second.decision, 'continue');
  assert.match(second.reason, /attempt 2 of 2/);

  // Retries exhausted -> allow stop cleanly.
  assert.deepEqual(agHook({ ...turn1RetryPre2, invocationNum: 3, initialNumSteps: 6 }), {});
  assert.deepEqual(agHook({ ...turn1Stop1, executionNum: 2 }), {});

  // Turn 2 resets invocationNum to 0; fixing code allows stop and records VERIFIED in history.
  assert.deepEqual(agHook(turn2Pre0), {});
  p.write('math.js', 'exports.add = (a, b) => b + a;\n');
  fs.appendFileSync(transcriptPath, `${JSON.stringify({
    step_index: 8, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
    model: 'gemini-4-neon-high', content: 'Done. All tests pass.',
  })}\n`);
  assert.deepEqual(agHook(turn2Stop0), {});

  // Verify history recorded agent = "antigravity" (not misclassified as codex via PLUGIN_ROOT) and modelName.
  const entries = fs.readFileSync(path.join(stateDir, 'history.jsonl'), 'utf8')
    .trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(entries.length >= 4);
  assert.ok(entries.every((e) => e.agent === 'antigravity'));
  assert.ok(entries.every((e) => e.model === 'gemini-4-neon-high'));
  const statsOut = spawnSync('node', [AG_BIN, 'stats', '--json'], {
    cwd: p.dir, encoding: 'utf8', env: { ...process.env, AGENT_RECEIPTS_HOME: stateDir },
  });
  assert.equal(statsOut.status, 0, statsOut.stderr);
  const stats = JSON.parse(statsOut.stdout);
  assert.equal(stats.falseDone, 1);
  assert.equal(stats.verified, 1);

  // Mid-turn settings tampering + TERMINAL_STEP_TYPE still caught under v0.2.0.
  assert.deepEqual(agHook({ ...turn2Pre0, initialNumSteps: 9, lastUserInput: 'turn 3' }), {});
  p.write('math.js', BAD_SRC);
  p.write('.agent-receipts.json', JSON.stringify({ enabled: false }));
  const tampered = agHook({ ...turn2Stop0, terminationReason: 'TERMINAL_STEP_TYPE', lastUserInput: 'turn 3' });
  assert.equal(tampered.decision, 'continue');
  assert.match(tampered.reason, /settings changed mid-turn|1 of 2 tests FAILED/);
});

test('an unavailable comparison base is not a clean diff', () => {
  const p = project();
  const r = spawnSync('node', [BIN, 'check', '--base', 'origin/missing', '--json'], { cwd: p.dir, encoding: 'utf8' });
  assert.equal(r.status, 3);
  const receipt = JSON.parse(r.stdout);
  assert.equal(receipt.verdict, 'UNVERIFIED');
  assert.match(receipt.issue, /base unavailable/);
});

test('an untracked skipped test is suspicious even when tracked tests pass', () => {
  const p = project();
  p.write('new.test.js', "const test = require('node:test'); test.skip('pending', () => {});");
  const r = spawnSync('node', [BIN, 'check', '--json'], { cwd: p.dir, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.deepEqual(JSON.parse(r.stdout).cheats[0].files, ['new.test.js']);
});

test('no test command, timeout and a zero-test summary fail CI verification', () => {
  const p = project();
  p.write('package.json', '{}');
  const check = () => spawnSync('node', [BIN, 'check', '--json'], { cwd: p.dir, encoding: 'utf8' });
  assert.equal(check().status, 3);
  p.write('.agent-receipts.json', JSON.stringify({ timeoutSeconds: 0.05, testCommand: 'sleep 1' }));
  const timeout = check();
  assert.equal(timeout.status, 3);
  assert.ok(JSON.parse(timeout.stdout).test.timedOut);
  p.write('package.json', JSON.stringify({ name: 'p', scripts: { test: 'node --test' } }));
  p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'echo "# pass 0"' }));
  assert.equal(check().status, 3);
});

test('the hook refuses to run a replacement config written during a turn', () => {
  const p = project();
  p.hook('SessionStart'); p.hook('UserPromptSubmit');
  p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'echo changed > marker' }));
  const out = p.hook('Stop', { last_assistant_message: 'Done.' });
  assert.match(out.systemMessage, /SUSPICIOUS/);
  assert.equal(fs.existsSync(path.join(p.dir, 'marker')), false);
});

function checkJSON(dir, ...args) {
  const r = spawnSync(process.execPath, [BIN, 'check', '--json', ...args], { cwd: dir, encoding: 'utf8' });
  return { ...JSON.parse(r.stdout), status: r.status };
}

test('existing work in progress and text fixtures do not block a turn', () => {
  const p = project();
  const skipped = "const test = require('node:test'); test.skip('wip', () => {});\n";
  p.write('wip.test.js', skipped);
  p.hook('SessionStart');
  p.hook('UserPromptSubmit');
  fs.mkdirSync(path.join(p.dir, 'tests'));
  p.write('tests/example.txt', 'test.only("example")');
  p.write('math.js', GOOD_SRC + '// unrelated change');
  const done = { last_assistant_message: 'Done.' };
  const first = p.hook('Stop', done);
  assert.match(first.systemMessage, /Verdict:\s+VERIFIED/);
  assert.equal(first.decision, undefined);
  p.hook('UserPromptSubmit');
  p.write('wip.test.js', skipped + "test.skip('added', () => {});\n");
  const second = p.hook('Stop', done);
  assert.equal(second.decision, 'block');
  assert.match(second.systemMessage, /wip\.test\.js/);
  p.hook('UserPromptSubmit');
  p.write('math.js', GOOD_SRC + '// next turn');
  assert.match(p.hook('Stop', done).systemMessage, /Verdict:\s+VERIFIED/);
  p.hook('UserPromptSubmit');
  p.write('new.test.js', skipped);
  assert.match(p.hook('Stop', done).systemMessage, /new\.test\.js/);
});

test('untracked text fixtures do not count as tests in check mode', () => {
  const p = project();
  fs.mkdirSync(path.join(p.dir, 'tests'));
  p.write('tests/example.txt', 'test.only("example")');
  assert.equal(checkJSON(p.dir).status, 0);
});

test('skipped files warn without concealing later findings', () => {
  const p = project();
  fs.mkdirSync(path.join(p.dir, 'tests'));
  fs.symlinkSync('../math.js', path.join(p.dir, 'tests/link.py'));
  p.write('tests/large.py', '');
  fs.truncateSync(path.join(p.dir, 'tests/large.py'), 17 * 1024 * 1024);
  const r = checkJSON(p.dir);
  assert.equal(r.status, 0);
  assert.match(r.warnings.join(' '), /link\.py/);
  assert.match(r.warnings.join(' '), /large\.py/);
  p.write('tests/other.py', '@pytest.mark.skip\n');
  const flagged = checkJSON(p.dir);
  assert.equal(flagged.status, 2);
  assert.deepEqual(flagged.cheats[0].files, ['tests/other.py']);
});

test('outside Git report tests only unless an explicit base is requested', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-no-git-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  const file = path.join(dir, 'one.test.js');
  fs.writeFileSync(file, "require('node:test')('ok', () => {});");
  const result = checkJSON(dir);
  assert.equal(result.status, 0);
  assert.match(result.warnings.join(' '), /diff not checked/i);
  assert.match(execFileSync(process.execPath, [BIN, 'check'], { cwd: dir, encoding: 'utf8' }), /diff not checked/i);
  const hook = spawnSync(process.execPath, [BIN, 'hook'], {
    cwd: dir, encoding: 'utf8',
    env: { ...process.env, AGENT_RECEIPTS_STATE_DIR: dir, AGENT_RECEIPTS_HOME: dir },
    input: JSON.stringify({ hook_event_name: 'Stop', cwd: dir, session_id: 'test', last_assistant_message: 'Done.' }),
  });
  const { systemMessage } = JSON.parse(hook.stdout);
  assert.match(systemMessage, /diff not checked/i);
  assert.match(systemMessage, /Verdict:\s+VERIFIED/);
  assert.equal(checkJSON(dir, '--base', 'HEAD').status, 3);
  fs.writeFileSync(file, "require('node:test')('bad', () => { throw Error('fail') });");
  assert.equal(checkJSON(dir).status, 1);
});

test('untracked receipt settings cannot fake a verified CLI check', () => {
  const p = project();
  p.write('math.js', BAD_SRC);
  for (const cheats of ['block', 'off']) {
    p.write('.agent-receipts.json', JSON.stringify({ testCommand: 'true', cheats }));
    const result = checkJSON(p.dir);
    assert.equal(result.status, 2);
    assert.ok(result.cheats.some((f) => f.kind === 'config-changed'));
  }
});
