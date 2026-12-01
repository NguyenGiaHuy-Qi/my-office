import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createPipeline, normalizePlan, normalizeReview } from '../../server/antigravity/pipeline.mjs';
import { BEST_AVAILABLE, DEFAULT_RANK, createModelConfig, selectModel } from '../../server/antigravity/model-selection.mjs';
import { parseLine } from '../../server/antigravity/output-parser.mjs';
import { createAntigravityProvider } from '../../server/antigravity/provider.mjs';
import { handleAntigravityRoutes } from '../../server/antigravity/api.mjs';

function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-orch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeFakeProvider(dir, { reportedModel = 'gemini-4-hydrogen-xhigh', getDiff } = {}) {
  const executeCalls = [];
  const resumeCalls = [];
  const sessions = new Map();
  let seq = 0;

  const resolveModel = (requested, callNum, kind, id) => (
    typeof reportedModel === 'function' ? reportedModel(callNum, kind, id, requested) : reportedModel
  );

  const provider = {
    async executeTask({ prompt, dir: taskDir, profile, model, owner, title, source, wait }) {
      void profile; void owner; void title; void source; void wait;
      const idx = ++seq;
      const id = `agy_00000000-0000-4000-8000-${String(idx).padStart(12, '0')}`;
      executeCalls.push({ prompt, dir: taskDir, model, id });
      const used = resolveModel(model, idx, 'execute', id);
      const s = {
        id,
        status: 'completed',
        model,
        workspace: { worktreePath: path.join(dir, `wt-${idx}`), workingDirectory: dir, branch: `wt/${idx}` },
        turns: [{ n: 1, prompt, response: 'DONE', model: used }],
        filesChanged: [{ path: 'src/app.js', status: 'M' }],
        error: null,
      };
      sessions.set(id, s);
      return s;
    },
    async resumeSession(id, { prompt, wait }) {
      void wait;
      resumeCalls.push({ id, prompt });
      const s = sessions.get(id);
      if (!s) throw Object.assign(new Error(`Session not found: ${id}`), { code: 'notFound' });
      const used = resolveModel(s.model, resumeCalls.length, 'resume', id);
      s.status = 'completed';
      s.turns.push({ n: s.turns.length + 1, prompt, response: 'UPDATED', model: used });
      return s;
    },
    getSession: (id) => {
      const s = sessions.get(id);
      if (!s) throw Object.assign(new Error(`Session not found: ${id}`), { code: 'notFound' });
      return s;
    },
    async getFileChanges(id) {
      const s = sessions.get(id);
      const d = getDiff ? getDiff(id, s) : {
        files: [{ path: 'src/app.js', status: 'M' }],
        diffStat: ' src/app.js | 2 ++',
        diff: `diff-${id}-${s?.turns?.length || 0}`,
      };
      return { id, workspace: s?.workspace, available: true, ...d };
    },
  };

  return { provider, sessions, executeCalls, resumeCalls };
}

function fakeHttp(method, pathname, { body = null, loopback = true, contentType = 'application/json' } = {}) {
  const req = { method, headers: { 'content-type': contentType } };
  const res = {};
  return {
    req,
    res,
    ctx: {
      url: new URL(`http://x${pathname}`),
      isLoopback: () => loopback,
      sameOriginOf: () => true,
      authorized: () => true,
      readJson: async () => body,
      json: (r, code, data) => { r.code = code; r.data = data; },
    },
  };
}

test('1. selectModel: BEST_AVAILABLE picks gemini-4-hydrogen-xhigh, or high when xhigh missing, or first listed', () => {
  const r1 = selectModel({
    requested: BEST_AVAILABLE,
    available: ['gemini-3.8-flash-low', 'gemini-4-hydrogen-high', 'gemini-4-hydrogen-xhigh'],
  });
  assert.equal(r1.resolved, 'gemini-4-hydrogen-xhigh');
  assert.equal(r1.source, 'default');
  assert.equal(r1.requested, BEST_AVAILABLE);
  assert.ok(r1.limitations.some((l) => /configured ranking/.test(l)));

  const r2 = selectModel({
    available: ['claude-sonnet-4-6', 'gemini-4-hydrogen-high'],
  });
  assert.equal(r2.resolved, 'gemini-4-hydrogen-high');

  const r3 = selectModel({
    available: ['custom-a', 'custom-b'],
  });
  assert.equal(r3.resolved, 'custom-a');
  assert.ok(r3.limitations.some((l) => /No ranked model is available; used the first model agy lists/.test(l)));
});

test('2. selectModel: unavailable user model throws modelUnavailable without substitution', () => {
  assert.throws(
    () => selectModel({ requested: 'unknown-model', available: ['gemini-4-hydrogen-high', 'claude-sonnet-4-6'] }),
    (err) => err.code === 'modelUnavailable'
      && err.message.includes('unknown-model')
      && err.message.includes('gemini-4-hydrogen-high')
      && err.message.includes('claude-sonnet-4-6'),
  );
});

test('3. selectModel: empty available list throws noModels', () => {
  assert.throws(() => selectModel({ available: [] }), { code: 'noModels' });
  assert.throws(() => selectModel({ requested: BEST_AVAILABLE, available: [] }), { code: 'noModels' });
});

test('4. start() with unavailable user model throws and never calls provider.executeTask', async (t) => {
  const dir = makeTempDir(t);
  const fp = makeFakeProvider(dir);
  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'pipelines.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => ['gemini-4-hydrogen-high', 'claude-sonnet-4-6'],
    runCliImpl: async () => ({ code: 0, stdout: '{}', stderr: '' }),
  });

  await assert.rejects(
    pipe.start({ masterTask: 'Build X', dir, model: 'gemini-4-hydrogen-xhigh', wait: true }),
    { code: 'modelUnavailable' },
  );
  assert.equal(fp.executeCalls.length, 0);
  assert.equal(pipe.list().length, 0);
});

test('5. resolved model passed to executeTask; mismatched init model fails subtask with Model substituted', async (t) => {
  const dir = makeTempDir(t);
  const okRunCli = async (bin, args) => {
    if (bin === 'claude') {
      return { code: 0, stdout: JSON.stringify({ result: JSON.stringify({ verdict: 'approve', summary: 'ok', criteria: [{ criterion: 'c1', met: true }], issues: [] }) }) };
    }
    if (bin === 'codex') {
      fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', criteria: [], issues: [] }));
      return { code: 0, stdout: '' };
    }
    return { code: 0, stdout: '' };
  };

  // Matching model
  const fpOk = makeFakeProvider(dir, { reportedModel: 'gemini-4-hydrogen-xhigh' });
  const pipeOk = createPipeline({
    provider: fpOk.provider,
    file: path.join(dir, 'p1.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => ['gemini-4-hydrogen-xhigh', 'gemini-3.8-flash-low'],
    runCliImpl: okRunCli,
  });
  const pOk = await pipeOk.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(fpOk.executeCalls[0].model, 'gemini-4-hydrogen-xhigh');
  assert.equal(pOk.subtasks[0].modelUsed, 'gemini-4-hydrogen-xhigh');
  assert.equal(pOk.subtasks[0].modelVerified, true);

  // Substituted model
  const fpSub = makeFakeProvider(dir, { reportedModel: 'gemini-3.8-flash-low' });
  const pipeSub = createPipeline({
    provider: fpSub.provider,
    file: path.join(dir, 'p2.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => ['gemini-4-hydrogen-xhigh', 'gemini-3.8-flash-low'],
    runCliImpl: okRunCli,
  });
  const pSub = await pipeSub.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(fpSub.executeCalls[0].model, 'gemini-4-hydrogen-xhigh');
  assert.equal(pSub.subtasks[0].status, 'failed');
  assert.equal(pSub.subtasks[0].modelUsed, 'gemini-3.8-flash-low');
  assert.equal(pSub.subtasks[0].modelVerified, false);
  assert.match(pSub.subtasks[0].error, /Model substituted: requested gemini-4-hydrogen-xhigh, agy ran gemini-3\.8-flash-low/);

  // Unreported model
  const fpUnverified = makeFakeProvider(dir, { reportedModel: null });
  const pipeUnv = createPipeline({
    provider: fpUnverified.provider,
    file: path.join(dir, 'p3.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => ['gemini-4-hydrogen-xhigh'],
    runCliImpl: okRunCli,
  });
  const pUnv = await pipeUnv.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(pUnv.subtasks[0].modelUsed, null);
  assert.equal(pUnv.subtasks[0].modelVerified, false);
});

test('6. defect registry: round 1 issues A,B; round 2 issue B only -> A resolved, B recurring with attempts 2', async (t) => {
  const dir = makeTempDir(t);
  const fp = makeFakeProvider(dir);
  let claudeRound = 0;
  const runCliImpl = async (bin, args) => {
    if (bin === 'claude') {
      claudeRound++;
      if (claudeRound === 1) {
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'changes_requested',
              summary: 'issues A and B',
              criteria: [{ criterion: 'c1', met: false }],
              issues: [
                { severity: 'medium', category: 'functional', title: 'Issue A', detail: 'fix A', file: 'a.js' },
                { severity: 'high', category: 'quality', title: 'Issue B', detail: 'fix B', file: 'b.js' },
              ],
            }),
          }),
        };
      }
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'changes_requested',
            summary: 'B still present',
            criteria: [{ criterion: 'c1', met: false }],
            issues: [
              { severity: 'high', category: 'quality', title: 'Issue B', detail: 'still B', file: 'b.js' },
            ],
          }),
        }),
      };
    }
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
    return { code: 0, stdout: '' };
  };

  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'pipelines.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    runCliImpl,
  });
  const p = await pipe.start({
    masterTask: 'Task',
    dir,
    maxCorrections: 1,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });

  const defects = p.subtasks[0].defects;
  const defA = defects.find((d) => d.key === 'issue-a');
  const defB = defects.find((d) => d.key === 'issue-b');
  assert.equal(defA.status, 'resolved');
  assert.equal(defA.resolvedRound, 2);
  assert.equal(defA.attempts, 1);
  assert.equal(defB.status, 'recurring');
  assert.equal(defB.attempts, 2);
  assert.equal(defB.firstRound, 1);
  assert.equal(defB.lastRound, 2);
});

test('7. loop guard: same defect three rounds in a row sets sub.blocked and finalStatus BLOCKED', async (t) => {
  const dir = makeTempDir(t);
  const fp = makeFakeProvider(dir);
  const runCliImpl = async (bin, args) => {
    if (bin === 'claude') {
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'changes_requested',
            summary: 'Broken auth remains',
            criteria: [{ criterion: 'auth', met: false }],
            issues: [{ severity: 'high', category: 'functional', title: 'Broken auth', detail: 'fails check', file: 'auth.js' }],
          }),
        }),
      };
    }
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
    return { code: 0, stdout: '' };
  };

  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'pipelines.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    runCliImpl,
  });
  const p = await pipe.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });

  assert.equal(p.subtasks[0].corrections, 2);
  assert.equal(p.subtasks[0].blocked, "Defect 'Broken auth' persists after 2 corrections; reassess the approach");
  assert.equal(p.gates.implementation.status, 'BLOCKED');
  assert.equal(p.finalStatus, 'BLOCKED');
});

test('8. loop guard: same diffHash after a fix sets sub.blocked Correction produced no code change', async (t) => {
  const dir = makeTempDir(t);
  const fp = makeFakeProvider(dir, {
    getDiff: () => ({
      files: [{ path: 'src/app.js', status: 'M' }],
      diffStat: ' src/app.js | 1 +',
      diff: 'identical-diff-content',
    }),
  });
  let claudeCalls = 0;
  const runCliImpl = async (bin, args) => {
    if (bin === 'claude') {
      claudeCalls++;
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'changes_requested',
            summary: 'missing fix',
            criteria: [{ criterion: 'c1', met: false }],
            issues: [{ severity: 'medium', category: 'functional', title: 'Missing fix', detail: 'fix it' }],
          }),
        }),
      };
    }
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
    return { code: 0, stdout: '' };
  };

  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'pipelines.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    runCliImpl,
  });
  const p = await pipe.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });

  assert.equal(claudeCalls, 1);
  assert.equal(p.subtasks[0].blocked, 'Correction produced no code change');
  assert.equal(p.gates.implementation.status, 'BLOCKED');
  assert.equal(p.finalStatus, 'BLOCKED');
});

test('9. gates: COMPLETE, COMPLETE_WITH_LIMITATIONS, FAILED on failing test, and test regression loop guard', async (t) => {
  const dir = makeTempDir(t);
  const events = [];
  const planJson = {
    analysis: { objective: 'Build API', assumptions: ['Node 22'], risks: ['none'] },
    acceptanceCriteria: ['Route returns 200', 'Auth enforced'],
    testStrategy: ['Unit tests'],
    subtasks: [{
      id: 's1',
      title: 'Implement route',
      objective: 'Add route',
      files: ['src/route.js'],
      constraints: ['No new deps'],
      dependsOn: [],
      acceptanceCriteria: ['Route returns 200'],
      tests: ['node --test'],
      deliverables: ['src/route.js'],
    }],
  };

  // 9a: all commands pass -> COMPLETE
  {
    const fp = makeFakeProvider(dir);
    const runCliImpl = async (bin, args, { stdin }) => {
      if (bin === 'claude') {
        if (stdin.startsWith('You are the planning lead')) {
          return { code: 0, stdout: JSON.stringify({ result: JSON.stringify(planJson) }) };
        }
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'great',
              criteria: [{ criterion: 'Route returns 200', met: true }],
              issues: [],
            }),
          }),
        };
      }
      if (bin === 'codex') {
        fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'clean', issues: [] }));
        return { code: 0, stdout: '' };
      }
      return { code: 0, stdout: '# pass 2\n# fail 0\n', stderr: '' };
    };

    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'p-complete.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      models: async () => ['gemini-4-hydrogen-xhigh'],
      runCliImpl,
      onEvent: (e) => events.push(e),
    });
    const p = await pipe.start({
      title: 'API endpoint',
      kind: 'api',
      masterTask: 'Add API endpoint',
      acceptanceCriteria: ['Auth enforced', 'Returns JSON'],
      dir,
      testCommand: 'npm test',
      buildCommand: 'npm run build',
      regressionCommand: 'npm run regression',
      wait: true,
    });
    assert.equal(p.finalStatus, 'COMPLETE');
    for (const g of Object.values(p.gates)) assert.equal(g.status, 'PASS');
    assert.deepEqual(p.acceptanceCriteria, ['Auth enforced', 'Returns JSON', 'Route returns 200']);
    assert.equal(p.delivery.finalStatus, 'COMPLETE');
    assert.deepEqual(p.delivery.model.used, ['gemini-4-hydrogen-xhigh']);
    assert.ok(events.some((e) => e.type === 'pipeline' && e.step === 'qa-gates' && e.stepStatus));
  }

  // 9b: no commands -> COMPLETE_WITH_LIMITATIONS
  {
    const fp = makeFakeProvider(dir);
    const runCliImpl = async (bin, args) => {
      if (bin === 'claude') {
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'great',
              criteria: [{ criterion: 'Route returns 200', met: true }],
              issues: [],
            }),
          }),
        };
      }
      fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'clean', issues: [] }));
      return { code: 0, stdout: '' };
    };
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'p-lim.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      models: async () => ['gemini-4-hydrogen-xhigh'],
      runCliImpl,
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.finalStatus, 'COMPLETE_WITH_LIMITATIONS');
    assert.equal(p.gates.testing.status, 'NOT_VERIFIED');
    assert.equal(p.gates.regression.status, 'NOT_VERIFIED');
    assert.equal(p.gates.build.status, 'NOT_VERIFIED');
    assert.equal(p.gates.requirements.status, 'PASS');
    assert.equal(p.gates.implementation.status, 'PASS');
    assert.equal(p.gates.security.status, 'PASS');
    assert.equal(p.gates.evidence.status, 'PASS');
  }

  // 9c: failing test -> FAILED; also test regression (c)
  {
    const fp = makeFakeProvider(dir);
    let claudeCalls = 0;
    let testCalls = 0;
    const runCliImpl = async (bin, args) => {
      if (bin === 'claude') {
        claudeCalls++;
        if (claudeCalls === 1) {
          return {
            code: 0,
            stdout: JSON.stringify({
              result: JSON.stringify({
                verdict: 'changes_requested',
                summary: 'needs tweak',
                criteria: [{ criterion: 'works', met: false }],
                issues: [{ severity: 'medium', category: 'functional', title: 'Tweak', detail: 'fix' }],
              }),
            }),
          };
        }
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'looks good',
              criteria: [{ criterion: 'works', met: true }],
              issues: [],
            }),
          }),
        };
      }
      if (bin === 'codex') {
        fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'clean', issues: [] }));
        return { code: 0, stdout: '' };
      }
      testCalls++;
      // Round 1 passes; round 2 and beyond fail -> regression on round 2
      return testCalls === 1
        ? { code: 0, stdout: '# pass 2\n# fail 0\n', stderr: '' }
        : { code: 1, stdout: '# pass 1\n# fail 1\n', stderr: '' };
    };
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'p-fail.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl,
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      maxCorrections: 1,
      testCommand: 'npm test',
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.subtasks[0].rounds[1].regression, true);
    assert.ok(p.subtasks[0].defects.some((d) => d.category === 'regression'));
    assert.equal(p.gates.testing.status, 'FAIL');
    assert.equal(p.finalStatus, 'FAILED');
  }

  // 9d: Codex error -> security NOT_VERIFIED -> FAILED; security issue -> FAIL
  {
    const fp = makeFakeProvider(dir);
    const runCliImpl = async (bin) => {
      if (bin === 'claude') {
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'ok',
              criteria: [{ criterion: 'works', met: true }],
              issues: [],
            }),
          }),
        };
      }
      return { code: 1, stdout: '', stderr: 'codex error' };
    };
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'p-codex-err.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl,
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.gates.security.status, 'NOT_VERIFIED');
    assert.equal(p.finalStatus, 'FAILED');
  }
});

test('10. normalizePlan accepts old {subtasks:[{prompt}]} and new structured shape', () => {
  const legacy = normalizePlan({
    subtasks: [{ id: 's1', title: 'Legacy', prompt: 'Legacy prompt text', dependsOn: [] }],
  }, 'Master');
  assert.equal(legacy[0].prompt, 'Legacy prompt text');

  const structured = normalizePlan({
    subtasks: [{
      id: 's1',
      title: 'Structured',
      objective: 'Implement widget',
      files: ['src/widget.js'],
      constraints: ['Keep API stable'],
      dependsOn: [],
      acceptanceCriteria: ['Widget renders cleanly'],
      tests: ['tests/widget.test.mjs'],
      deliverables: ['src/widget.js'],
    }],
  }, 'Build widget');
  for (const heading of [
    'Task ID', 'Objective', 'Context (master task)', 'Files', 'Constraints',
    'Dependencies', 'Acceptance criteria', 'Required tests', 'Deliverables',
    'When done, report: files created, files modified, implementation decisions, tests written, known limitations, remaining issues. Do not change unrelated modules or expand the scope.',
  ]) {
    assert.ok(structured[0].prompt.includes(heading), `expected prompt to contain ${heading}`);
  }
});

test('11. persistence: pipeline saved in implementing reloads as interrupted; resume skips reviewed subtasks', async (t) => {
  const dir = makeTempDir(t);
  const file = path.join(dir, 'pipelines.json');
  const pipeId = 'pipe_11111111-1111-4111-8111-111111111111';
  const s1Session = 'agy_00000000-0000-4000-8000-000000000001';
  const s2Session = 'agy_00000000-0000-4000-8000-000000000002';

  fs.writeFileSync(file, JSON.stringify({
    version: 1,
    pipelines: [{
      id: pipeId,
      title: 'Resumed',
      kind: 'feature',
      masterTask: 'Finish work',
      dir,
      userAcceptanceCriteria: ['c1'],
      acceptanceCriteria: ['c1'],
      modelSelection: null,
      testCommand: null,
      buildCommand: null,
      regressionCommand: null,
      maxCorrections: 3,
      parallel: false,
      profile: 'autonomous',
      status: 'implementing',
      createdAt: 1000,
      updatedAt: 1000,
      steps: [],
      qa: null,
      gates: null,
      finalStatus: null,
      delivery: null,
      approval: null,
      error: null,
      subtasks: [
        {
          id: 's1',
          title: 'Already reviewed',
          prompt: 'done',
          dependsOn: [],
          status: 'reviewed',
          sessionId: s1Session,
          worktree: path.join(dir, 'wt-1'),
          workingDirectory: dir,
          branch: 'wt/1',
          files: [{ path: 'a.js', status: 'M' }],
          diffStat: ' a.js | 1 +',
          reviews: {
            claude: [{ reviewer: 'claude', verdict: 'approve', summary: 'ok', criteria: [{ criterion: 'c1', met: true }], issues: [], at: 1 }],
            codex: { reviewer: 'codex', verdict: 'approve', summary: 'ok', criteria: [], issues: [], at: 1 },
          },
          corrections: 0,
          defects: [],
          rounds: [],
          blocked: null,
          modelUsed: null,
          modelVerified: false,
        },
        {
          id: 's2',
          title: 'Was implementing',
          prompt: 'finish s2',
          dependsOn: [],
          status: 'implementing',
          sessionId: s2Session,
          reviews: { claude: [], codex: null },
          corrections: 0,
          defects: [],
          rounds: [],
          blocked: null,
          modelUsed: null,
          modelVerified: false,
        },
      ],
    }],
  }));

  const fp = makeFakeProvider(dir);
  fp.sessions.set(s1Session, {
    id: s1Session,
    status: 'completed',
    workspace: { worktreePath: path.join(dir, 'wt-1'), workingDirectory: dir, branch: 'wt/1' },
    turns: [{ n: 1, prompt: 'done', response: 'DONE', model: null }],
    filesChanged: [{ path: 'a.js', status: 'M' }],
  });
  fp.sessions.set(s2Session, {
    id: s2Session,
    status: 'interrupted',
    workspace: { worktreePath: path.join(dir, 'wt-2'), workingDirectory: dir, branch: 'wt/2' },
    turns: [{ n: 1, prompt: 'started', response: '', model: null }],
    filesChanged: [],
  });

  let claudeCalls = 0;
  let codexCalls = 0;
  const runCliImpl = async (bin, args) => {
    if (bin === 'claude') {
      claudeCalls++;
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'approve',
            summary: 's2 ok',
            criteria: [{ criterion: 'c1', met: true }],
            issues: [],
          }),
        }),
      };
    }
    codexCalls++;
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 's2 codex ok', issues: [] }));
    return { code: 0, stdout: '' };
  };

  const pipe = createPipeline({
    provider: fp.provider,
    file,
    claudeBin: 'claude',
    codexBin: 'codex',
    runCliImpl,
  });

  assert.equal(pipe.get(pipeId).status, 'interrupted');
  const resumed = await pipe.resume(pipeId);
  assert.equal(resumed.status, 'awaiting_approval');
  assert.equal(resumed.finalStatus, 'COMPLETE_WITH_LIMITATIONS');
  assert.equal(fp.executeCalls.length, 0);
  assert.deepEqual(fp.resumeCalls.map((c) => c.id), [s2Session]);
  assert.equal(claudeCalls, 1);
  assert.equal(codexCalls, 1);

  await assert.rejects(pipe.resume(pipeId), { code: 'badState' });
});

test('12. output-parser init event exposes model and provider stores turn.model', async (t) => {
  const dir = makeTempDir(t);
  const withModel = parseLine('{"event":"init","conversation_id":"conv-1","init":{"model":"gemini-4-hydrogen-xhigh","cwd":"/repo","tools":["read_file"]}}');
  assert.equal(withModel.type, 'init');
  assert.equal(withModel.model, 'gemini-4-hydrogen-xhigh');

  const withoutModel = parseLine('{"event":"init","conversation_id":"conv-2","init":{"cwd":"/repo","tools":[]}}');
  assert.equal(withoutModel.model, null);

  const spawnImpl = () => {
    const child = new EventEmitter();
    child.pid = 42424;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdout.on('end', () => child.emit('close', 0, null));
    queueMicrotask(() => {
      child.stdout.write(`${JSON.stringify({ event: 'init', conversation_id: 'c0ffee00-0000-4000-8000-000000000009', init: { model: 'gemini-4-hydrogen-high', cwd: dir, tools: ['write_file'] } })}\n`);
      child.stdout.write(`${JSON.stringify({ event: 'result', result: { conversation_id: 'c0ffee00-0000-4000-8000-000000000009', status: 'SUCCESS', response: 'OK' } })}\n`);
      child.stdout.end();
      child.stderr.end();
    });
    return child;
  };

  const provider = createAntigravityProvider({
    dataDir: path.join(dir, 'data'),
    worktrees: { create: async (d, owner) => ({ worktreePath: d, workingDirectory: d, repoRoot: d, branch: 'b1', owner }), release: () => {} },
    bin: 'fake-agy',
    spawnImpl,
    git: async () => '',
    app: async () => ({ installed: false }),
  });

  const s = await provider.executeTask({ prompt: 'hello', dir, model: 'gemini-4-hydrogen-high', wait: true });
  assert.equal(s.turns[0].model, 'gemini-4-hydrogen-high');
  provider.shutdown();
});

test('normalizeReview + modelConfig + api routes: GET/POST models, pipeline error codes, and resume endpoint', async (t) => {
  const rev = normalizeReview({
    verdict: 'changes_requested',
    summary: 'bad',
    criteria: Array.from({ length: 35 }, (_, i) => ({ criterion: `c${i}`, met: i % 2 === 0 })),
    issues: [{ severity: 'high', category: 'security', title: 'XSS', detail: 'unescaped', file: 'ui.js' }],
  }, 'claude');
  assert.equal(rev.criteria.length, 30);
  assert.equal(rev.issues[0].category, 'security');
  assert.equal(rev.issues[0].file, 'ui.js');

  const dir = makeTempDir(t);
  const cfgFile = path.join(dir, 'models.json');
  const modelConfig = createModelConfig({ file: cfgFile });
  assert.deepEqual(modelConfig.get(), { default: BEST_AVAILABLE, rank: DEFAULT_RANK });

  assert.throws(() => modelConfig.set({ default: 'bad model!' }), { code: 'badModelConfig' });
  assert.throws(() => modelConfig.set({ rank: new Array(31).fill('gemini-4-hydrogen-high') }), { code: 'badModelConfig' });

  const available = ['gemini-4-hydrogen-high', 'claude-sonnet-4-6'];
  const fp = makeFakeProvider(dir, { reportedModel: 'gemini-4-hydrogen-high' });
  let failPlan = false;
  const runCliImpl = async (bin, args, { stdin }) => {
    if (bin === 'claude') {
      if (stdin.startsWith('You are the planning lead')) {
        if (failPlan) return { code: 1, stdout: '', stderr: 'plan boom' };
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              subtasks: [{ id: 's1', title: 'T1', prompt: 'do t1' }],
            }),
          }),
        };
      }
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'approve',
            summary: 'ok',
            criteria: [{ criterion: 'c1', met: true }],
            issues: [],
          }),
        }),
      };
    }
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
    return { code: 0, stdout: '' };
  };
  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'pipelines.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => available,
    modelConfig,
    runCliImpl,
  });
  const fakeProviderForApi = { healthCheck: async () => ({ auth: { modelIds: available } }) };

  let h = fakeHttp('GET', '/api/antigravity/models');
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig, models: async () => available });
  assert.equal(h.res.code, 200);
  assert.deepEqual(h.res.data.models, available);
  assert.equal(h.res.data.best, 'gemini-4-hydrogen-high');

  h = fakeHttp('POST', '/api/antigravity/models', { body: { default: 'claude-sonnet-4-6', rank: ['claude-sonnet-4-6', 'gemini-4-hydrogen-high'] } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig, models: async () => available });
  assert.equal(h.res.code, 200);
  assert.equal(h.res.data.config.default, 'claude-sonnet-4-6');
  assert.equal(createModelConfig({ file: cfgFile }).get().default, 'claude-sonnet-4-6');

  // Restore default BEST_AVAILABLE so fp's gemini-4-hydrogen-high matches
  modelConfig.set({ default: BEST_AVAILABLE, rank: ['gemini-4-hydrogen-high', 'claude-sonnet-4-6'] });

  h = fakeHttp('POST', '/api/antigravity/models', { body: { default: 'invalid model id' } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig, models: async () => available });
  assert.equal(h.res.code, 400);

  h = fakeHttp('POST', '/api/antigravity/pipelines', { body: { masterTask: 'x', dir, model: 'nope' } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig });
  assert.equal(h.res.code, 409);
  assert.equal(h.res.data.code, 'modelUnavailable');

  h = fakeHttp('POST', '/api/antigravity/pipelines', { body: { masterTask: 'x', dir, kind: 'unknown-kind' } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig });
  assert.equal(h.res.code, 400);
  assert.equal(h.res.data.code, 'badKind');

  const emptyPipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'empty-models.json'),
    models: async () => [],
    modelConfig,
  });
  h = fakeHttp('POST', '/api/antigravity/pipelines', { body: { masterTask: 'x', dir, model: BEST_AVAILABLE } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: emptyPipe, modelConfig });
  assert.equal(h.res.code, 503);
  assert.equal(h.res.data.code, 'noModels');

  // Start a pipeline that fails during planning, then resume it via API
  failPlan = true;
  h = fakeHttp('POST', '/api/antigravity/pipelines', { body: { masterTask: 'x', dir, kind: 'feature', wait: true } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig });
  assert.equal(h.res.code, 200);
  assert.equal(h.res.data.pipeline.status, 'failed');
  const failedId = h.res.data.pipeline.id;

  failPlan = false;
  h = fakeHttp('POST', `/api/antigravity/pipelines/${failedId}/resume`, { body: { wait: true } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig });
  assert.equal(h.res.code, 200);
  assert.equal(h.res.data.pipeline.status, 'awaiting_approval');
  assert.equal(h.res.data.pipeline.finalStatus, 'COMPLETE_WITH_LIMITATIONS');

  // Resume API endpoint 409 on badState
  h = fakeHttp('POST', `/api/antigravity/pipelines/${failedId}/resume`, { body: {} });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: fakeProviderForApi, pipeline: pipe, modelConfig });
  assert.equal(h.res.code, 409);
  assert.equal(h.res.data.code, 'badState');
});

test('D1 regression: two synchronous resume() calls reject the second with badState and run implement once', async (t) => {
  const dir = makeTempDir(t);
  const file = path.join(dir, 'pipelines.json');
  const pipeId = 'pipe_22222222-2222-4222-8222-222222222222';

  fs.writeFileSync(file, JSON.stringify({
    version: 1,
    pipelines: [{
      id: pipeId,
      title: 'Concurrent resume test',
      kind: 'feature',
      masterTask: 'Finish work',
      dir,
      userAcceptanceCriteria: ['c1'],
      acceptanceCriteria: ['c1'],
      modelSelection: null,
      testCommand: null,
      buildCommand: null,
      regressionCommand: null,
      maxCorrections: 3,
      parallel: false,
      profile: 'autonomous',
      status: 'implementing',
      createdAt: 1000,
      updatedAt: 1000,
      steps: [],
      qa: null,
      gates: null,
      finalStatus: null,
      delivery: null,
      approval: null,
      error: null,
      subtasks: [{
        id: 's1',
        title: 'Pending subtask',
        prompt: 'implement s1',
        dependsOn: [],
        status: 'pending',
        reviews: { claude: [], codex: null },
        corrections: 0,
        defects: [],
        rounds: [],
        blocked: null,
        modelUsed: null,
        modelVerified: false,
      }],
    }],
  }));

  const fp = makeFakeProvider(dir);
  const baseExecute = fp.provider.executeTask;
  fp.provider.executeTask = async (opts) => {
    await new Promise((r) => setTimeout(r, 20));
    return baseExecute(opts);
  };

  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const pipe = createPipeline({
    provider: fp.provider,
    file,
    claudeBin: 'claude',
    codexBin: 'codex',
    runCliImpl: async (bin, args) => {
      if (bin === 'claude') {
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'ok',
              criteria: [{ criterion: 'c1', met: true }],
              issues: [],
            }),
          }),
        };
      }
      fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
      return { code: 0, stdout: '' };
    },
    onEvent: (e) => {
      if (e.id === pipeId && e.status === 'awaiting_approval') resolveDone();
    },
  });

  const first = pipe.resume(pipeId, { wait: false });
  const second = pipe.resume(pipeId, { wait: false });

  await assert.rejects(second, { code: 'badState' });
  await first;
  await done;
  pipe.flush();

  assert.equal(fp.executeCalls.length, 1);
  assert.equal(fp.resumeCalls.length, 0);
  assert.equal(pipe.get(pipeId).status, 'awaiting_approval');
});

test('D2 regression: Codex non-security critical/high issue fails implementation, not security; Codex security issue fails security', async (t) => {
  const dir = makeTempDir(t);

  // Functional high issue in Codex -> security PASS, implementation FAIL, finalStatus FAILED
  {
    const fp = makeFakeProvider(dir);
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'd2-functional.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: async (bin, args) => {
        if (bin === 'claude') {
          return {
            code: 0,
            stdout: JSON.stringify({
              result: JSON.stringify({
                verdict: 'approve',
                summary: 'ok',
                criteria: [{ criterion: 'c1', met: true }],
                issues: [],
              }),
            }),
          };
        }
        fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({
          verdict: 'changes_requested',
          summary: 'functional bug',
          issues: [{ severity: 'high', category: 'functional', title: 'Missing null guard', detail: 'throws on null' }],
        }));
        return { code: 0, stdout: '' };
      },
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.gates.security.status, 'PASS');
    assert.equal(p.gates.implementation.status, 'FAIL');
    assert.match(p.gates.implementation.reason, /Codex review requested changes: Missing null guard/);
    assert.equal(p.finalStatus, 'FAILED');
  }

  // Security high issue in Codex -> security FAIL, finalStatus FAILED
  {
    const fp = makeFakeProvider(dir);
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'd2-security.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: async (bin, args) => {
        if (bin === 'claude') {
          return {
            code: 0,
            stdout: JSON.stringify({
              result: JSON.stringify({
                verdict: 'approve',
                summary: 'ok',
                criteria: [{ criterion: 'c1', met: true }],
                issues: [],
              }),
            }),
          };
        }
        fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({
          verdict: 'changes_requested',
          summary: 'security bug',
          issues: [{ severity: 'high', category: 'security', title: 'SQL injection', detail: 'unsanitized query' }],
        }));
        return { code: 0, stdout: '' };
      },
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.gates.security.status, 'FAIL');
    assert.equal(p.finalStatus, 'FAILED');
  }
});

test('D3 regression: configured non-BEST_AVAILABLE default reports source config while explicit user model keeps user', async (t) => {
  const dir = makeTempDir(t);
  const modelConfig = createModelConfig({ file: path.join(dir, 'models.json') });
  modelConfig.set({ default: 'gemini-4-hydrogen-high' });

  const available = ['gemini-4-hydrogen-xhigh', 'gemini-4-hydrogen-high'];
  const fp = makeFakeProvider(dir, {
    reportedModel: (...args) => args[3],
  });
  const pipe = createPipeline({
    provider: fp.provider,
    file: path.join(dir, 'd3.json'),
    claudeBin: 'claude',
    codexBin: 'codex',
    models: async () => available,
    modelConfig,
    runCliImpl: async (bin, args) => {
      if (bin === 'claude') {
        return {
          code: 0,
          stdout: JSON.stringify({
            result: JSON.stringify({
              verdict: 'approve',
              summary: 'ok',
              criteria: [{ criterion: 'c1', met: true }],
              issues: [],
            }),
          }),
        };
      }
      fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
      return { code: 0, stdout: '' };
    },
  });

  const fromConfig = await pipe.start({
    masterTask: 'Task',
    dir,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(fromConfig.modelSelection.source, 'config');
  assert.equal(fromConfig.modelSelection.resolved, 'gemini-4-hydrogen-high');

  const fromUser = await pipe.start({
    masterTask: 'Task',
    dir,
    model: 'gemini-4-hydrogen-xhigh',
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(fromUser.modelSelection.source, 'user');
  assert.equal(fromUser.modelSelection.resolved, 'gemini-4-hydrogen-xhigh');

  const fromBest = await pipe.start({
    masterTask: 'Task',
    dir,
    model: BEST_AVAILABLE,
    subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
    wait: true,
  });
  assert.equal(fromBest.modelSelection.source, 'default');
  assert.equal(fromBest.modelSelection.resolved, 'gemini-4-hydrogen-xhigh');

  modelConfig.set({ default: 'missing-configured-model' });
  await assert.rejects(
    pipe.start({ masterTask: 'Task', dir, subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }], wait: true }),
    { code: 'modelUnavailable' },
  );
});

test('E1 regression: auto-denied turn with no files retries once in the same session; second failure stops without another retry', async (t) => {
  const dir = makeTempDir(t);
  const okReviews = async (bin, args) => {
    if (bin === 'claude') {
      return {
        code: 0,
        stdout: JSON.stringify({
          result: JSON.stringify({
            verdict: 'approve',
            summary: 'ok',
            criteria: [{ criterion: 'c1', met: true }],
            issues: [],
          }),
        }),
      };
    }
    fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
    return { code: 0, stdout: '' };
  };

  // Case 1: first executeTask fails with auto-denied + no files, single retry succeeds
  {
    const fp = makeFakeProvider(dir, {
      getDiff: (_id, s) => (s?.turns?.length > 1
        ? { files: [{ path: 'src/app.js', status: 'M' }], diffStat: ' src/app.js | 1 +', diff: 'retried-diff' }
        : { files: [], diffStat: '', diff: '' }),
    });
    const baseExec = fp.provider.executeTask;
    const baseResume = fp.provider.resumeSession;
    fp.provider.executeTask = async (opts) => {
      const s = await baseExec(opts);
      s.status = 'failed';
      s.error = 'Antigravity produced nothing: headless mode auto-denied ReadFile';
      s.filesChanged = [];
      return s;
    };
    fp.provider.resumeSession = async (id, opts) => {
      const s = await baseResume(id, opts);
      s.status = 'completed';
      s.error = null;
      s.filesChanged = [{ path: 'src/app.js', status: 'M' }];
      return s;
    };

    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'e1-pass.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: okReviews,
    });
    const p = await pipe.start({
      masterTask: 'Implement task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'edit src/app.js' }],
      wait: true,
    });
    assert.equal(p.subtasks[0].status, 'reviewed');
    assert.equal(fp.resumeCalls.length, 1);
    assert.match(fp.resumeCalls[0].prompt, /ReadFile/);
    assert.match(fp.resumeCalls[0].prompt, /work only inside the workspace root with file tools; do not access anything outside it/i);
    assert.ok(p.steps.some((st) => st.name === 'antigravity-retry:s1' && st.status === 'completed'));
  }

  // Case 2: retry also fails with auto-denied -> subtask fails and never retries a second time
  {
    const fp = makeFakeProvider(dir, {
      getDiff: () => ({ files: [], diffStat: '', diff: '' }),
    });
    const baseExec = fp.provider.executeTask;
    const baseResume = fp.provider.resumeSession;
    fp.provider.executeTask = async (opts) => {
      const s = await baseExec(opts);
      s.status = 'failed';
      s.error = 'Antigravity produced nothing: headless mode auto-denied ReadFile';
      s.filesChanged = [];
      return s;
    };
    fp.provider.resumeSession = async (id, opts) => {
      const s = await baseResume(id, opts);
      s.status = 'failed';
      s.error = 'Antigravity produced nothing: headless mode auto-denied ReadFile';
      return s;
    };

    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'e1-fail.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: okReviews,
    });
    const p = await pipe.start({
      masterTask: 'Implement task',
      dir,
      subtasks: [{ id: 's1', title: 'S1', prompt: 'edit src/app.js' }],
      wait: true,
    });
    assert.equal(p.subtasks[0].status, 'failed');
    assert.equal(fp.resumeCalls.length, 1);
    assert.equal(p.steps.filter((st) => st.name === 'antigravity-retry:s1').length, 1);
    assert.equal(p.gates.implementation.status, 'FAIL');
    assert.equal(p.finalStatus, 'FAILED');
  }
});

test('E2 regression: zero-test runner output reports no_tests and NOT_VERIFIED gate, while non-runner output keeps exit-code rule', async (t) => {
  const dir = makeTempDir(t);

  // Case 1: regressionCommand runs 0 tests -> NOT_VERIFIED; buildCommand outputs "ok\n" -> PASS
  {
    const fp = makeFakeProvider(dir);
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'e2-notests.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: async (bin, args) => {
        if (bin === 'claude') {
          return {
            code: 0,
            stdout: JSON.stringify({
              result: JSON.stringify({
                verdict: 'approve',
                summary: 'ok',
                criteria: [{ criterion: 'c1', met: true }],
                issues: [],
              }),
            }),
          };
        }
        if (bin === 'codex') {
          fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
          return { code: 0, stdout: '' };
        }
        const cmd = args.at(-1);
        if (cmd.includes('regression')) return { code: 0, stdout: '# tests 0\n# pass 0\n# fail 0\n', stderr: '' };
        if (cmd.includes('build')) return { code: 0, stdout: 'ok\n', stderr: '' };
        return { code: 0, stdout: '# tests 2\n# pass 2\n# fail 0\n', stderr: '' };
      },
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      testCommand: 'node --test unit',
      regressionCommand: 'node --test regression',
      buildCommand: 'node --check build.js',
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.subtasks[0].regression.status, 'no_tests');
    assert.equal(p.gates.regression.status, 'NOT_VERIFIED');
    assert.equal(p.gates.regression.reason, 'regressionCommand ran 0 tests');
    assert.equal(p.subtasks[0].build.status, 'passed');
    assert.equal(p.gates.build.status, 'PASS');
    assert.equal(p.gates.testing.status, 'PASS');
    assert.equal(p.finalStatus, 'COMPLETE_WITH_LIMITATIONS');
  }

  // Case 2: in review rounds, no_tests is not passed and does not trigger false regression on a subsequent fail
  {
    const fp = makeFakeProvider(dir);
    let claudeCalls = 0;
    let testCalls = 0;
    const pipe = createPipeline({
      provider: fp.provider,
      file: path.join(dir, 'e2-rounds.json'),
      claudeBin: 'claude',
      codexBin: 'codex',
      runCliImpl: async (bin, args) => {
        if (bin === 'claude') {
          claudeCalls++;
          return {
            code: 0,
            stdout: JSON.stringify({
              result: JSON.stringify(claudeCalls === 1
                ? { verdict: 'changes_requested', summary: 'fix', criteria: [{ criterion: 'c1', met: false }], issues: [{ severity: 'medium', category: 'functional', title: 'Fix', detail: 'd' }] }
                : { verdict: 'approve', summary: 'ok', criteria: [{ criterion: 'c1', met: true }], issues: [] }),
            }),
          };
        }
        if (bin === 'codex') {
          fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] }));
          return { code: 0, stdout: '' };
        }
        testCalls++;
        return testCalls === 1
          ? { code: 0, stdout: '# tests 0\n# pass 0\n# fail 0\n', stderr: '' }
          : { code: 1, stdout: '# tests 1\n# pass 0\n# fail 1\n', stderr: '' };
      },
    });
    const p = await pipe.start({
      masterTask: 'Task',
      dir,
      maxCorrections: 1,
      testCommand: 'node --test',
      subtasks: [{ id: 's1', title: 'S1', prompt: 'do s1' }],
      wait: true,
    });
    assert.equal(p.subtasks[0].rounds[0].tests.status, 'no_tests');
    assert.equal(p.subtasks[0].rounds[1].regression, undefined);
    assert.equal(p.gates.testing.status, 'FAIL');
  }
});

test('19. QA installs deps once in a fresh worktree, builds before the regression/e2e run; API defaults dir to My Office', async (t) => {
  const dir = makeTempDir(t);
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{}');
  const fp = makeFakeProvider(dir);
  const shell = [];
  const runCliImpl = async (bin, args, { stdin } = {}) => {
    if (bin === 'claude') {
      const plan = { subtasks: [{ id: 's1', title: 'x', objective: 'x' }] };
      const review = { verdict: 'approve', summary: 'ok', criteria: [], issues: [] };
      return { code: 0, stdout: JSON.stringify({ result: JSON.stringify(stdin.startsWith('You are the planning lead') ? plan : review) }) };
    }
    if (bin === 'codex') { fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ verdict: 'approve', summary: 'ok', issues: [] })); return { code: 0, stdout: '' }; }
    shell.push(args.at(-1));
    return { code: 0, stdout: '# pass 1\n# fail 0\n', stderr: '' };
  };
  const pipe = createPipeline({ provider: fp.provider, file: path.join(dir, 'p.json'), claudeBin: 'claude', codexBin: 'codex', runCliImpl });
  await pipe.start({ masterTask: 'x', dir, testCommand: 'T', buildCommand: 'B', regressionCommand: 'R', wait: true });
  assert.equal(shell.filter((c) => c.startsWith('npm ci')).length, 1, 'npm ci runs once per worktree');
  assert.ok(shell[0].startsWith('npm ci'), 'deps install before any command');
  const qa = shell.slice(shell.lastIndexOf('T'));
  assert.deepEqual(qa, ['T', 'B', 'R'], 'build runs before regression');

  const seen = [];
  const h = fakeHttp('POST', '/api/antigravity/pipelines', { body: { masterTask: 'x', dir: '  ' } });
  await handleAntigravityRoutes(h.req, h.res, { ...h.ctx, provider: {}, pipeline: { start: async (o) => { seen.push(o.dir); return { id: 'p' }; } } });
  assert.equal(seen[0], path.resolve(import.meta.dirname, '..', '..'));
});
