import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWorktreeManager } from '../../server/worktrees.mjs';
import { createAntigravityProvider } from '../../server/antigravity/provider.mjs';
import { createPipeline, extractJson, topoOrder, normalizePlan } from '../../server/antigravity/pipeline.mjs';
import { handleAntigravityRoutes } from '../../server/antigravity/api.mjs';

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'fake-agy.mjs');
const fakeSpawn = (bin, args, opts) => spawn(process.execPath, [FAKE, ...args], opts);
const git = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });

function repoWithProvider(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-pipe-'));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo); git(['init', '-q'], repo);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n'); git(['add', '.'], repo); git(['commit', '-qm', 'base'], repo);
  fs.writeFileSync(path.join(repo, 'user-edit.txt'), 'keep me\n');
  const provider = createAntigravityProvider({ dataDir: path.join(root, 'data'), worktrees: createWorktreeManager({ root: path.join(root, 'wt') }), bin: 'fake', spawnImpl: fakeSpawn, app: async () => ({ installed: false }) });
  t.after(() => provider.shutdown());
  return { root, repo, provider };
}

test('helpers: json extraction, plan normalization, dependency order', () => {
  assert.deepEqual(extractJson('noise {"a":{"b":"}"}} tail'), { a: { b: '}' } });
  assert.equal(extractJson('none'), null);
  const plan = normalizePlan({ subtasks: [{ id: 'x', prompt: 'p', dependsOn: ['y', 'ghost'] }, { id: 'y', prompt: 'q' }] }, 'm');
  assert.deepEqual(plan[0].dependsOn, ['y']);
  assert.deepEqual(topoOrder(plan).map((s) => s.id), ['y', 'x']);
  assert.equal(normalizePlan(null, 'fallback task')[0].prompt, 'fallback task');
});

test('pipeline: Claude plans, Antigravity implements in worktrees, Claude requests a fix, Codex reviews, QA, human approval without merging', async (t) => {
  const { root, repo, provider } = repoWithProvider(t);
  const before = git(['status', '--porcelain'], repo);
  const calls = [];
  let claudeReviews = 0;
  const runCliImpl = async (bin, args, { cwd, stdin }) => {
    calls.push({ bin, cwd, args, stdin: stdin.slice(0, 80) });
    if (bin === 'claude') {
      if (stdin.startsWith('You are the planning lead')) {
        return { code: 0, stdout: JSON.stringify({ result: 'Plan:\n{"subtasks":[{"id":"s1","title":"first","prompt":"make first"},{"id":"s2","title":"second","prompt":"make other"},{"id":"s3","title":"third","prompt":"SECOND build on s1","dependsOn":["s1"]}]}', session_id: 'p1' }) };
      }
      claudeReviews++;
      const verdict = claudeReviews === 1 ? '{"verdict":"changes_requested","summary":"missing x","issues":[{"severity":"medium","title":"x","detail":"add x"}]}' : '{"verdict":"approve","summary":"good","issues":[]}';
      return { code: 0, stdout: JSON.stringify({ result: verdict }) };
    }
    if (bin === 'codex') { fs.writeFileSync(args[args.indexOf('-o') + 1], '{"verdict":"approve","summary":"independently fine","issues":[]}'); return { code: 0, stdout: '' }; }
    throw new Error(`unexpected ${bin}`);
  };
  const pipe = createPipeline({ provider, file: path.join(root, 'data', 'pipelines.json'), claudeBin: 'claude', codexBin: 'codex', runCliImpl });
  const p = await pipe.start({ masterTask: 'Build the thing', dir: repo, maxCorrections: 1, wait: true });
  assert.equal(p.status, 'awaiting_approval', p.error);
  assert.deepEqual(p.subtasks.map((s) => s.status), ['reviewed', 'reviewed', 'reviewed']);
  const [s1, s2, s3] = p.subtasks;
  assert.notEqual(s1.worktree, s2.worktree, 'independent subtasks get separate worktrees');
  assert.equal(s3.sessionId, s1.sessionId, 'dependent subtask continues in its dependency session');
  assert.equal(s1.corrections, 1);
  assert.deepEqual(s1.reviews.claude.map((r) => r.verdict), ['changes_requested', 'approve']);
  assert.equal(s1.reviews.codex.verdict, 'approve');
  assert.ok(calls.filter((c) => c.bin === 'claude').every((c) => c.args.includes('plan')), 'Claude always runs read-only (permission-mode plan)');
  assert.ok(calls.filter((c) => c.bin === 'codex').every((c) => c.args.includes('read-only')), 'Codex reviews in a read-only sandbox');
  assert.ok(p.qa.passed, p.qa.blockers.join('; '));
  // a correction prompt went back to Antigravity in the same conversation
  assert.ok(provider.getSession(s1.sessionId).turns.some((tn) => tn.prompt.startsWith('The lead engineer reviewed')));
  const done = pipe.decide(p.id, { decision: 'approve', note: 'looks good' });
  assert.equal(done.status, 'approved');
  assert.equal(done.approval.mergeCommands.length, 2);
  assert.equal(git(['status', '--porcelain'], repo), before, 'main checkout untouched; nothing merged');
  assert.throws(() => pipe.decide(p.id, { decision: 'approve' }), /not awaiting/);
});

test('pipeline: a failing review or missing changes blocks QA but still waits for a human', async (t) => {
  const { root, repo, provider } = repoWithProvider(t);
  const runCliImpl = async (bin, args) => {
    if (bin === 'claude') return { code: 0, stdout: JSON.stringify({ result: '{"verdict":"approve","summary":"ok","issues":[]}' }) };
    fs.writeFileSync(args[args.indexOf('-o') + 1], '{"verdict":"changes_requested","summary":"bug","issues":[{"severity":"high","title":"sql injection","detail":"..."}]}');
    return { code: 0, stdout: '' };
  };
  const pipe = createPipeline({ provider, file: path.join(root, 'p.json'), claudeBin: 'claude', codexBin: 'codex', runCliImpl });
  const p = await pipe.start({ masterTask: 'do', dir: repo, subtasks: [{ id: 's1', title: 't', prompt: 'make it' }], wait: true });
  assert.equal(p.status, 'awaiting_approval');
  assert.equal(p.qa.passed, false);
  assert.ok(p.qa.blockers.some((b) => /Codex review is changes_requested/.test(b)));
  assert.ok(p.qa.blockers.some((b) => /Security Gate/.test(b)), 'high severity finding trips the security gate');
});

function fakeHttp(method, pathname, { body = null, loopback = true, contentType = 'application/json' } = {}) {
  const req = { method, headers: { 'content-type': contentType } };
  const res = {};
  return { req, res, ctx: { url: new URL(`http://x${pathname}`), isLoopback: () => loopback, sameOriginOf: () => true, authorized: () => true, readJson: async () => body, json: (r, code, data) => { r.code = code; r.data = data; } } };
}

test('api: loopback + JSON required, approval required for Remote Control, unknown session 404', async (t) => {
  const { provider } = repoWithProvider(t);
  let h = fakeHttp('GET', '/api/antigravity/sessions', { loopback: false });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider });
  assert.equal(h.res.code, 403);
  h = fakeHttp('POST', '/api/antigravity/tasks', { contentType: 'text/plain' });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider });
  assert.equal(h.res.code, 403);
  h = fakeHttp('POST', '/api/antigravity/remote-control/start', { body: {} });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider });
  assert.equal(h.res.code, 428); assert.equal(h.res.data.code, 'approvalRequired');
  h = fakeHttp('GET', '/api/antigravity/sessions/agy_00000000-0000-4000-8000-000000000000');
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider });
  assert.equal(h.res.code, 404);
  h = fakeHttp('POST', '/api/antigravity/tasks', { body: { prompt: 'x', dir: 'Z:\\does-not-exist' } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider });
  assert.equal(h.res.code, 400); assert.equal(h.res.data.code, 'invalidDir');
});
