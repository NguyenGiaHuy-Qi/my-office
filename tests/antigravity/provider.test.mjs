import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWorktreeManager } from '../../server/worktrees.mjs';
import { createAntigravityProvider } from '../../server/antigravity/provider.mjs';
import { createSessionManager } from '../../server/antigravity/session-manager.mjs';
import { parseLine, createAccumulator, parseRemoteControlLog, parseRemoteControlStatus, normalizeAcpUpdate } from '../../server/antigravity/output-parser.mjs';
import { buildPrintArgs, assertNoBypass } from '../../server/antigravity/cli-adapter.mjs';
import { classify, outcomeFor, createPermissionManager } from '../../server/antigravity/permission-manager.mjs';

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'fake-agy.mjs');
const fakeSpawn = (bin, args, opts) => spawn(process.execPath, [FAKE, ...args], opts);
const git = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });

function setup(t, extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-prov-'));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  git(['init', '-q'], repo);
  fs.writeFileSync(path.join(repo, 'README.md'), 'base\n');
  git(['add', '.'], repo); git(['commit', '-qm', 'base'], repo);
  fs.writeFileSync(path.join(repo, 'uncommitted.txt'), 'user work\n'); // must survive untouched
  const worktrees = createWorktreeManager({ root: path.join(root, 'wt') });
  const dataDir = path.join(root, 'data');
  const events = [];
  const provider = createAntigravityProvider({ dataDir, worktrees, bin: 'fake-agy', spawnImpl: fakeSpawn, onEvent: (e) => events.push(e), app: async () => ({ installed: false }), ...extra });
  t.after(() => { provider.shutdown(); try { git(['worktree', 'prune'], repo); } catch { /* ignore */ } });
  return { root, repo, provider, events, dataDir, worktrees };
}

test('parser: stream-json init/step/tool/text/result and plain json', () => {
  const acc = createAccumulator();
  const lines = [
    '{"event":"init","conversation_id":"abc","init":{"cwd":"x","tools":["a","b"]}}',
    '{"event":"step_update","step_update":{"conversation_id":"abc","step_index":2,"state":"DONE","step_type":"tool","tool_name":"write_file","tool_info":{"parameters":{"Path":"C:\\\\w\\\\a.txt"}}}}',
    '{"event":"step_update","step_update":{"step_index":3,"state":"ACTIVE","step_type":"agent_response","text_delta":"DO"}}',
    '{"event":"step_update","step_update":{"step_index":3,"state":"DONE","step_type":"agent_response","text_delta":"NE"}}',
    '{"event":"result","result":{"conversation_id":"abc","status":"SUCCESS","response":"DONE\\n","usage":{"total_tokens":9}}}',
    'not json',
  ];
  const evs = lines.map(parseLine);
  assert.deepEqual(evs.map((e) => e.type), ['init', 'tool', 'text', 'text', 'result', 'raw']);
  evs.forEach((e) => acc.push(e));
  const s = acc.summary();
  assert.equal(s.conversationId, 'abc'); assert.equal(s.ok, true); assert.equal(s.response, 'DONE\n');
  assert.deepEqual(s.filesTouched, ['C:\\w\\a.txt']);
  assert.equal(parseLine('{"conversation_id":"z","status":"SUCCESS","response":"hi"}').type, 'result');
  assert.equal(normalizeAcpUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'x' } }).text, 'x');
});

test('parser: remote control log and daemon status are reported honestly', () => {
  assert.equal(parseRemoteControlLog('').state, 'unknown');
  // real agy 1.5.18 lines: the saved default is off, but the session still connects (--remote-control overrides it)
  const head = [
    'I1 server.go:5278] [RemoteControl] RemoteControlEnabled value: false',
    'I1 server.go:6515] [RemoteControl] Staying disconnected: remote-control-setting-enabled Mendel flag is off',
    'I1 server.go:5948] [RemoteControl] Mendel flags changed (remote-control-setting-enabled=true, remote-control-proxy-server-url="x:443"), re-evaluating the connection',
  ];
  const live = parseRemoteControlLog([...head, 'I1 remote_control_v2.go:2234] [remote-control-9da67cf5-d7e8-4de7-8b8c-d383d5c6a14a-v2] Connection status: Connected'].join('\n'));
  assert.equal(live.state, 'connected'); assert.equal(live.instance, '9da67cf5-d7e8-4de7-8b8c-d383d5c6a14a');
  assert.equal(live.userSetting, false); assert.equal(live.serverFlag, true); assert.equal(live.viewerAttached, false);
  const viewed = parseRemoteControlLog([...head, 'I1 remote_control_v2.go:2234] [remote-control-3485a67e-99ae-4ded-aec3-02ae2dd9a49b-v2] Connection status: Connected',
    'I1 remote_control_v2.go:1872] [remote-control-3485a67e-99ae-4ded-aec3-02ae2dd9a49b-v2] TransportMultiplexer upgraded to authenticated WebRTC DataChannel'].join('\n'));
  assert.equal(viewed.state, 'connected'); assert.equal(viewed.viewerAttached, true);
  assert.equal(viewed.url, 'https://antigravity.google.com/r/3485a67e-99ae-4ded-aec3-02ae2dd9a49b-v2');
  // real agy 1.5.19 line written when the browser view's "reply REMOTE-OK" reached the CLI process
  const prompted = parseRemoteControlLog([...head, 'I1128 18:10:37.900641    3054 remote_control_v2.go:1872] [remote-control-3485a67e-99ae-4ded-aec3-02ae2dd9a49b-v2] TransportMultiplexer upgraded to authenticated WebRTC DataChannel',
    'I1128 18:22:14.503807    8683 latency_breakdown.go:168] SEND_USER_CASCADE_MESSAGE_LATENCY latency breakdown: map[active_user_state_latency_ms:0 blocking:false cascade_id:dca4809e-3ae4-4c58-937c-ec861433013f cascade_send_latency_ms:27]'].join('\n'));
  assert.deepEqual(prompted.prompts, [{ at: '18:22:14', conversationId: 'dca4809e-3ae4-4c58-937c-ec861433013f' }]);
  assert.deepEqual(viewed.prompts, []);
  const ended = parseRemoteControlLog([...head, 'I1 remote_control_v2.go:2234] [remote-control-ab-v2] Connection status: Connected', 'I1 remote_control_v2.go:2250] [remote-control-ab-v2] Connection loop exited: context canceled'].join('\n'));
  assert.equal(ended.state, 'ended'); assert.equal(ended.everConnected, true);
  assert.equal(parseRemoteControlLog(head.join('\n')).state, 'unverified', 'flag turned on, but no connection line: not claimed');
  assert.equal(parseRemoteControlLog(head.slice(0, 2).join('\n')).state, 'disconnected', 'server flag still off');
  const st = parseRemoteControlStatus('Daemon status: not registered\nInstance name: not assigned yet; the daemon generates one on its first start.');
  assert.equal(st.registered, false); assert.equal(st.instanceName, null);
});

test('cli args: verified flags only, bypass refused, bad input rejected', () => {
  const a = buildPrintArgs({ prompt: 'hi', conversationId: 'c0ffee00-0000-4000-8000-000000000001', remoteControl: true, logFile: 'x.log' });
  assert.deepEqual(a.slice(0, 6), ['-p', 'hi', '--output-format', 'stream-json', '--mode', 'accept-edits']);
  assert.ok(a.includes('--remote-control') && a.includes('--conversation'));
  assert.ok(!a.some((x) => /dangerously/.test(x)));
  assert.throws(() => assertNoBypass(['--dangerously-skip-permissions']), /bypass/i);
  assert.throws(() => buildPrintArgs({ prompt: '' }), /required/);
  assert.throws(() => buildPrintArgs({ prompt: 'x', mode: 'yolo' }), /mode/);
  assert.throws(() => buildPrintArgs({ prompt: 'x', conversationId: 'a;rm' }), /conversation/);
});

test('permissions: only read/edit inside the worktree are automatic', async () => {
  const ws = path.join(os.tmpdir(), 'wt-x');
  assert.equal(classify({ toolCall: { kind: 'edit', locations: [{ path: path.join(ws, 'a.js') }] } }, ws).decision, 'allow');
  assert.equal(classify({ toolCall: { kind: 'edit', locations: [{ path: path.join(os.tmpdir(), 'other', 'a.js') }] } }, ws).decision, 'ask');
  assert.equal(classify({ toolCall: { kind: 'execute' } }, ws).decision, 'ask');
  assert.equal(classify({ toolCall: { kind: 'delete', locations: [{ path: path.join(ws, 'a') }] } }, ws).decision, 'ask');
  const opts = { options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] };
  assert.equal(outcomeFor(opts, 'allow').outcome.optionId, 'y');
  assert.equal(outcomeFor(opts, 'reject').outcome.optionId, 'n');
  const pm = createPermissionManager({ timeoutMs: 50 });
  const r = await pm.request({ sessionId: 's', workspace: ws, params: { toolCall: { kind: 'execute' }, ...opts } });
  assert.equal(r.outcome.optionId, 'n', 'unanswered request is rejected on timeout');
  assert.equal(pm.history()[0].by, 'timeout');
});

test('autonomous CLI: runs in an isolated worktree, captures output, conversation, file changes; main checkout untouched', async (t) => {
  const { repo, provider } = setup(t);
  const before = git(['status', '--porcelain'], repo);
  const s = await provider.executeTask({ prompt: 'make a file', dir: repo, wait: true });
  assert.equal(s.status, 'completed', s.error);
  assert.notEqual(s.workspace.worktreePath, repo);
  assert.equal(s.conversationId, 'c0ffee00-0000-4000-8000-000000000001');
  assert.equal(provider.getTaskOutput(s.id).response, 'DONE\n');
  const ch = await provider.getFileChanges(s.id);
  assert.deepEqual(ch.files.map((f) => f.path), ['made.txt']);
  assert.match(ch.diff, /make a file/);
  assert.ok(!fs.existsSync(path.join(repo, 'made.txt')), 'nothing written to the main checkout');
  assert.equal(git(['status', '--porcelain'], repo), before, 'user changes preserved');
  assert.ok(provider.collectLogs(s.id).events.some((e) => e.type === 'tool'));
  // continuation reuses the conversation id in the same worktree
  await provider.resumeSession(s.id, { prompt: 'SECOND step', wait: true });
  const again = provider.getSession(s.id);
  assert.equal(again.turns.length, 2);
  assert.match(fs.readFileSync(path.join(again.workspace.workingDirectory, 'second.txt'), 'utf8'), /--conversation c0ffee00/);
});

test('failures and cancellation are reported, not hidden', async (t) => {
  const { repo, provider } = setup(t);
  const bad = await provider.executeTask({ prompt: 'FAIL now', dir: repo, wait: true });
  assert.equal(bad.status, 'failed'); assert.match(bad.error, /boom/);
  const slow = await provider.executeTask({ prompt: 'SLOW job', dir: repo });
  await new Promise((r) => setTimeout(r, 600));
  assert.throws(() => provider.closeSession(slow.id), /Cancel/);
  assert.equal(provider.cancelTask(slow.id), true);
  await provider.whenDone(slow.id);
  assert.equal(provider.getSession(slow.id).status, 'cancelled');
});

test('a "SUCCESS" that wrote outside the worktree, or did nothing because tools were denied, is reported as failed', async (t) => {
  const { repo, provider } = setup(t);
  const out = await provider.executeTask({ prompt: 'OUTSIDE please', dir: repo, wait: true });
  assert.equal(out.status, 'failed');
  assert.match(out.error, /outside its worktree/);
  assert.equal(out.turns[0].outsideWrites.length, 1);
  const denied = await provider.executeTask({ prompt: 'DENIED please', dir: repo, wait: true });
  assert.equal(denied.status, 'failed');
  assert.match(denied.error, /auto-denied Bash/);
  // the prompt carries the exact workspace root
  const ok = await provider.executeTask({ prompt: 'plain', dir: repo, wait: true });
  assert.match(fs.readFileSync(path.join(ok.workspace.workingDirectory, 'made.txt'), 'utf8'), /workspace root is exactly/);
});

test('ACP "/C:/..." locations are treated as inside the worktree', () => {
  if (process.platform !== 'win32') return;
  assert.equal(classify({ toolCall: { kind: 'edit', locations: [{ path: '/C:/w/t/a.js' }] } }, 'C:\\w\\t').decision, 'allow');
});

test('supervised profile records the Remote Control connection from the run log', async (t) => {
  const { repo, provider } = setup(t);
  const s = await provider.executeTask({ prompt: 'supervised', dir: repo, profile: 'supervised', wait: true });
  assert.equal(s.status, 'completed');
  assert.equal(s.remote.state, 'ended');
  assert.equal(s.remote.everConnected, true);
  assert.equal(s.remote.instance, 'fd656f97-4439-4b11-925e-289982bb8875');
});

test('ACP: session lifecycle, multi-turn, permission request waits for a human, crash then resume via session/load', async (t) => {
  const { repo, provider } = setup(t);
  const s = await provider.createSession({ dir: repo, profile: 'acp' });
  assert.equal(s.status, 'idle', s.error); assert.equal(s.acpSessionId, 'sess-fake-1');
  await provider.resumeSession(s.id, { prompt: 'hello', wait: true });
  assert.equal(provider.getTaskOutput(s.id).response, 'ACP:ok');
  // permission: execute kind is never automatic
  await provider.resumeSession(s.id, { prompt: 'PERM please' });
  let pending = [];
  for (let i = 0; i < 50 && !pending.length; i++) { await new Promise((r) => setTimeout(r, 50)); pending = provider.permissions.listPending(); }
  assert.equal(pending.length, 1); assert.equal(pending[0].kind, 'execute');
  provider.permissions.respond(pending[0].id, 'reject');
  await provider.whenDone(s.id);
  assert.equal(provider.getTaskOutput(s.id).response, 'ACP:no');
  // crash: process dies mid-turn -> failed; next prompt respawns and loads the same ACP session
  await provider.resumeSession(s.id, { prompt: 'CRASH', wait: true });
  assert.equal(provider.getSession(s.id).status, 'failed');
  await provider.resumeSession(s.id, { prompt: 'after crash', wait: true });
  const after = provider.getSession(s.id);
  assert.equal(after.status, 'idle', after.error);
  assert.ok(after.events.some((e) => e.stepType === 'session_loaded'));
  assert.ok(!after.events.some((e) => e.text === 'REPLAYED-HISTORY'), 'replayed history is not counted as new output');
  assert.ok(provider.closeSession(s.id));
});

test('server restart: running sessions become interrupted and keep their workspace', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agy-sm-')), 's.json');
  const a = createSessionManager({ file });
  const s = a.create({ profile: 'autonomous', workspace: { worktreePath: '/x' }, status: 'running' });
  a.flush();
  const b = createSessionManager({ file });
  assert.equal(b.get(s.id).status, 'interrupted');
  assert.equal(b.busyWorktree('/x'), null);
});

test('a running session cannot be driven twice at once', async (t) => {
  const { repo, provider } = setup(t);
  const slow = await provider.executeTask({ prompt: 'SLOW one', dir: repo });
  await assert.rejects(provider.resumeSession(slow.id, { prompt: 'again' }), /already running/);
  provider.cancelTask(slow.id); await provider.whenDone(slow.id);
});
