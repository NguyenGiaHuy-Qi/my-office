// "Làm video" (ui/video-sheet.js): a short narrated video in a Roblox-inspired look, made by an AI agent with the
// make-3d-video skill. The agent works in data/videos/<id>/, rewrites progress.json as it starts and finishes each
// step, and leaves final.mp4 there; the office turns that into a percentage, the current step and the minutes left.
// Only Claude Code can do every step from here today: headless Antigravity is not allowed to run commands, and Codex
// works offline on a separate Git copy (no ElevenLabs voice, and the video would land in that copy).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

// min: the usual minutes for the step; the estimate stretches or shrinks with how fast the earlier steps really went
export const VIDEO_STEPS = [
  { id: 'story', min: 2 }, { id: 'voice', min: 2 }, { id: 'plan', min: 3 },
  { id: 'scenes', min: 8 }, { id: 'render', min: 10 }, { id: 'finish', min: 2 },
];
const TOTAL_MIN = VIDEO_STEPS.reduce((a, s) => a + s.min, 0);
const STALL_MS = 20 * 60e3;
export const VIDEO_AGENTS = {
  claude: { ok: true },
  'codex-cli': { ok: false, why: 'codex' },
  antigravity: { ok: false, why: 'antigravity' },
};

/**
 * progress: { step, status: 'working'|'done'|'failed', note, at } as the agent last wrote it (at: the file's time);
 * seen: { [step]: when the office first saw it }; finished: final.mp4 exists.
 */
export function videoProgress({ startedAt, progress = null, seen = {}, finished = false, now }) {
  if (finished) return { state: 'done', percent: 100, stepIndex: VIDEO_STEPS.length - 1, step: 'finish', minutesLeft: 0, note: progress?.note || '' };
  const i = Math.max(0, VIDEO_STEPS.findIndex((s) => s.id === progress?.step));
  const cur = VIDEO_STEPS[i], stepDone = progress?.status === 'done';
  const before = VIDEO_STEPS.slice(0, i).reduce((a, s) => a + s.min, 0);
  const stepStart = seen[cur.id] ?? startedAt;
  // inside a step: credit for the time spent, but never the whole step until the agent says it is done
  const inStep = stepDone ? cur.min : Math.min(0.9, Math.max(0, now - stepStart) / (cur.min * 60e3)) * cur.min;
  const speed = before > 0 ? Math.min(3, Math.max(0.5, (stepStart - startedAt) / 60e3 / before)) : 1;
  const percent = Math.min(99, Math.round(((before + inStep) / TOTAL_MIN) * 100));
  const minutesLeft = Math.max(1, Math.round((TOTAL_MIN - before - inStep) * speed));
  const state = progress?.status === 'failed' ? 'failed' : now - (progress?.at ?? startedAt) > STALL_MS ? 'stalled' : 'working';
  return { state, percent, stepIndex: i, step: cur.id, minutesLeft, note: progress?.note || '' };
}

/** RobloxStudioBeta.exe in the newest Roblox "Versions" folder that has one, or null. */
export function findStudio(roots) {
  for (const root of roots) {
    let versions = [];
    try { versions = fs.readdirSync(path.join(root, 'Versions'), { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { continue; }
    const exes = versions.map((d) => path.join(root, 'Versions', d.name, 'RobloxStudioBeta.exe')).filter((f) => fs.existsSync(f));
    if (exes.length) return exes.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  }
  return null;
}

export function videoPrompt({ idea, voice }) {
  return [
    'Make a short narrated video for the boss, in a Roblox-inspired style.',
    `The idea: "${idea}"`,
    '',
    'Use the make-3d-video skill (the low-poly 3D video kit). Keep every file you make inside this folder.',
    'Look: Roblox-inspired. R6-style blocky avatars (square torso, rectangular arms and legs, a rounded head with a simple smiling face), bright plastic colours, a grey baseplate ground and a simple blocky town. No Roblox logos or trademarks.',
    'Length about 45 to 75 seconds, 16:9 at 1280x720. Write the narration in the same language as the idea.',
    voice
      ? 'Voice: make the voiceover with ElevenLabs from a node script that reads process.env.ELEVENLABS_API_KEY (never print, log or save the key). Pick a fitting premade voice from GET https://api.elevenlabs.io/v1/voices, then POST /v1/text-to-speech/<voice_id> with model_id "eleven_multilingual_v2" and save voice.mp3 here.'
      : 'Voice: there is no ElevenLabs key, so skip the voiceover. Time the shots from the script and show the narration as captions.',
    'Shell: only node and npx run without asking the boss. Do anything else (copying files, ffmpeg) from node scripts.',
    '',
    'Progress (required). When you start a step and again when you finish it, overwrite progress.json in this folder with:',
    '{"step": "<step id>", "status": "working" | "done" | "failed", "note": "<one short sentence for the boss>"}',
    `Step ids, in order: ${VIDEO_STEPS.map((s) => s.id).join(', ')}.`,
    'story: write the script to script.md. voice: voice.mp3 (or note that it was skipped). plan: the shot list.',
    'scenes: build the scenes. render: render the frames and the video. finish: add the voice and save final.mp4 here.',
    'If a step fails and you cannot fix it, write status "failed" with the reason in note, and stop.',
    'The video is finished when final.mp4 exists in this folder.',
  ].join('\n');
}

export function createVideos({ dataDir, startAgent, env = process.env, home = os.homedir(), now = Date.now,
  studioRoots = [path.join(env.ProgramFiles || 'C:\\Program Files', 'Roblox'), path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Roblox'), path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Roblox')] } = {}) {
  const root = path.join(dataDir, 'videos'), store = path.join(root, 'videos.json');
  let jobs = [];
  try { jobs = JSON.parse(fs.readFileSync(store, 'utf8')); } catch { /* none yet */ }
  const save = () => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(store, JSON.stringify(jobs, null, 2)); };

  function setup() {
    const exe = findStudio(studioRoots);
    return {
      // shortcut: videos never go through Studio yet (it needs building scenes over Roblox's Studio MCP and filming the
      // viewport); until that exists, Studio is reported as installed but not usable, and the sheet asks to go without it
      studio: { installed: !!exe, controllable: false },
      voice: !!env.ELEVENLABS_API_KEY,
      kit: fs.existsSync(path.join(home, '.claude', 'skills', 'make-3d-video', 'SKILL.md')),
      agents: VIDEO_AGENTS,
    };
  }

  function view(job) {
    const dir = path.join(root, job.id);
    let progress = null;
    try { progress = { ...JSON.parse(fs.readFileSync(path.join(dir, 'progress.json'), 'utf8')), at: fs.statSync(path.join(dir, 'progress.json')).mtimeMs }; } catch { /* not written yet, or mid-write */ }
    if (progress?.step && !job.seen[progress.step]) { job.seen[progress.step] = progress.at; save(); }
    const finished = fs.existsSync(path.join(dir, 'final.mp4'));
    return { id: job.id, idea: job.idea, agent: job.agent, startedAt: job.startedAt, ...videoProgress({ startedAt: job.startedAt, progress, seen: job.seen, finished, now: now() }) };
  }

  function create({ idea, agent = 'claude', withStudio = false } = {}) {
    idea = String(idea || '').trim();
    if (idea.length < 3 || idea.length > 1000) return { ok: false, code: 'badIdea' };
    if (!VIDEO_AGENTS[agent]?.ok) return { ok: false, code: 'agentNotReady' };
    const s = setup();
    if (!s.kit) return { ok: false, code: 'noKit' };
    if (withStudio && !s.studio.controllable) return { ok: false, code: 'studioNotReady' };
    const id = `${now().toString(36)}${crypto.randomBytes(3).toString('hex')}`, dir = path.join(root, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'progress.json'), JSON.stringify({ step: 'story', status: 'working', note: '' }));
    // addDirs: the agent runs in the video's folder and must also read (and run) the video kit's own folder
    const kit = path.join(home, '.claude', 'skills', 'make-3d-video');
    let real = kit; try { real = fs.realpathSync(kit); } catch { /* not a link */ }   // (the kit may live on another drive behind a junction)
    const r = startAgent(agent, { dir, text: videoPrompt({ idea, voice: s.voice }), addDirs: [...new Set([kit, real])] });
    if (!r?.ok) { fs.rmSync(dir, { recursive: true, force: true }); return { ok: false, code: r?.code || 'notStarted' }; }
    const job = { id, idea, agent, startedAt: now(), seen: { story: now() }, voice: s.voice };
    jobs.unshift(job); jobs = jobs.slice(0, 50); save();
    return { ok: true, video: view(job) };
  }

  const list = () => jobs.slice(0, 10).map(view);
  const finalFile = (id) => {
    const job = jobs.find((j) => j.id === String(id));
    const f = job && path.join(root, job.id, 'final.mp4');
    return f && fs.existsSync(f) ? f : null;
  };
  return { setup, create, list, finalFile };
}
