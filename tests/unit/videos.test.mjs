import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createVideos, videoProgress, findStudio, VIDEO_STEPS } from '../../server/videos.mjs';

const MIN = 60e3, T0 = Date.UTC(2026, 0, 1);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'videos-'));

test('progress: % from finished steps plus time in the current one, minutes left, stalled, failed, done', () => {
  const start = videoProgress({ startedAt: T0, progress: { step: 'story', status: 'working', at: T0 }, now: T0 });
  assert.deepEqual([start.percent, start.stepIndex, start.minutesLeft, start.state], [0, 0, 27, 'working']);

  // story + voice took 8 min instead of 4: twice as slow, so the 23 min still planned become about 46
  const scenes = videoProgress({ startedAt: T0, progress: { step: 'plan', status: 'working', at: T0 + 8 * MIN }, seen: { plan: T0 + 8 * MIN }, now: T0 + 8 * MIN });
  assert.equal(scenes.stepIndex, 2);
  assert.equal(scenes.percent, Math.round((4 / 27) * 100));
  assert.equal(scenes.minutesLeft, 46);

  const doneStep = videoProgress({ startedAt: T0, progress: { step: 'render', status: 'done', at: T0 + 20 * MIN }, seen: { render: T0 + 10 * MIN }, now: T0 + 20 * MIN });
  assert.equal(doneStep.percent, Math.round((25 / 27) * 100));

  assert.equal(videoProgress({ startedAt: T0, progress: { step: 'voice', status: 'failed', note: 'no key', at: T0 }, now: T0 }).state, 'failed');
  assert.equal(videoProgress({ startedAt: T0, progress: { step: 'render', status: 'working', at: T0 }, now: T0 + 21 * MIN }).state, 'stalled');
  const done = videoProgress({ startedAt: T0, finished: true, now: T0 });
  assert.deepEqual([done.state, done.percent, done.minutesLeft], ['done', 100, 0]);
  assert.equal(VIDEO_STEPS.length, 6);
});

test('Roblox Studio: found in a Versions folder, not the player alone', () => {
  const root = tmp(), v = path.join(root, 'Versions', 'version-abc');
  assert.equal(findStudio([root]), null);
  fs.mkdirSync(v, { recursive: true }); fs.writeFileSync(path.join(v, 'RobloxPlayerBeta.exe'), '');
  assert.equal(findStudio([root]), null, 'the player alone is not Studio');
  fs.writeFileSync(path.join(v, 'RobloxStudioBeta.exe'), '');
  assert.equal(findStudio([path.join(root, 'missing'), root]), path.join(v, 'RobloxStudioBeta.exe'));

});

test('create: Claude gets a brief with progress rules and never the key; other agents and missing Studio are refused', () => {
  const home = tmp(), data = tmp();
  fs.mkdirSync(path.join(home, '.claude', 'skills', 'make-3d-video'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'skills', 'make-3d-video', 'SKILL.md'), '');
  const started = [];
  let clock = T0;
  const v = createVideos({ dataDir: data, home, env: { ELEVENLABS_API_KEY: 'sk_secret_value' }, studioRoots: [], now: () => clock,
    startAgent: (agent, job) => { started.push({ agent, ...job }); return { ok: true }; } });

  assert.deepEqual(v.setup().studio, { installed: false, controllable: false });
  assert.equal(v.setup().voice, true);
  assert.equal(v.create({ idea: 'hi' }).code, 'badIdea');
  assert.equal(v.create({ idea: 'What if you had a superpower?', agent: 'antigravity' }).code, 'agentNotReady');
  assert.equal(v.create({ idea: 'What if you had a superpower?', withStudio: true }).code, 'studioNotReady');
  assert.equal(started.length, 0);

  const made = v.create({ idea: 'What if you had a superpower?' });
  assert.ok(made.ok);
  assert.equal(started[0].agent, 'claude');
  assert.deepEqual(started[0].addDirs, [path.join(home, '.claude', 'skills', 'make-3d-video')], 'the kit folder is opened to the agent');
  assert.ok(started[0].text.includes('progress.json') && started[0].text.includes('ELEVENLABS_API_KEY'));
  assert.ok(!started[0].text.includes('sk_secret_value'), 'the key value never goes into the brief');
  assert.equal(made.video.step, 'story');

  // the agent moves on: the office sees the new step and its time, and the finished file
  clock = T0 + 3 * MIN;
  fs.writeFileSync(path.join(started[0].dir, 'progress.json'), JSON.stringify({ step: 'voice', status: 'working', note: 'Recording' }));
  assert.equal(v.list()[0].step, 'voice');
  assert.equal(v.finalFile(made.video.id), null);
  fs.writeFileSync(path.join(started[0].dir, 'final.mp4'), 'x');
  assert.equal(v.list()[0].state, 'done');
  assert.equal(v.finalFile(made.video.id), path.join(started[0].dir, 'final.mp4'));

  // an agent that can't start leaves no folder behind
  const failing = createVideos({ dataDir: tmp(), home, env: {}, studioRoots: [], startAgent: () => ({ ok: false, code: 'busy' }) });
  assert.equal(failing.create({ idea: 'What if you had a superpower?' }).code, 'busy');
  assert.deepEqual(failing.list(), []);
});
