// Films scenes built in Roblox Studio (the "with Roblox Studio" video path of server/videos.mjs). Studio has no video
// export and the Studio MCP's screen_capture only shows the picture to the AI, so this helper records the Studio
// viewport from the screen with FFmpeg while it moves Studio's camera itself over the Studio MCP: one process starts the
// recording and the camera move, so the two stay in step (an AI starting them separately would be seconds apart).
// Copied into each video's folder. Run with node:
//   node studio-film.mjs studios                     -> the Studio windows the MCP can reach
//   node studio-film.mjs shoot shots.json            -> shots/<id>.mp4 for every shot
//   node studio-film.mjs assemble shots.json         -> final.mp4 (captions burned in, voice.mp3 added if present)
// shots.json: { "studio": "<studio_id, optional>", "shots": [{ "id": "s01", "seconds": 4, "caption": "…",
//   "from": { "pos": [x,y,z], "lookAt": [x,y,z] }, "to": { "pos": [x,y,z], "lookAt": [x,y,z] } }] }
// Needs: Studio open and visible on screen (not minimized, not covered) for the whole shoot.
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const FPS = 30;

/** StudioMCP.exe of the newest Roblox version that ships one (it moves with every Studio update). */
export function findStudioMcp(roots = defaultRoots()) {
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(path.join(root, 'Versions'), { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { continue; }
    const exes = dirs.map((d) => path.join(root, 'Versions', d.name, 'StudioMCP.exe')).filter((f) => fs.existsSync(f));
    if (exes.length) return exes.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  }
  return null;
}
function defaultRoots() {
  const e = process.env;
  return [path.join(e.ProgramFiles || 'C:\\Program Files', 'Roblox'), path.join(e['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Roblox'), path.join(e.LOCALAPPDATA || '', 'Roblox')];
}

/** A small MCP client over the exe's stdio (newline-delimited JSON-RPC). -> { call(tool, args), close() } */
export async function connectStudio(exe = findStudioMcp(), { timeoutMs = 15_000 } = {}) {
  if (!exe) throw new Error('StudioMCP.exe not found: is Roblox Studio installed?');
  const proc = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '', seq = 0;
  const waiting = new Map();
  proc.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      waiting.get(m.id)?.(m); waiting.delete(m.id);
    }
  });
  const rpc = (method, params, ms = timeoutMs) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Studio MCP did not answer ${method} in ${ms / 1000}s`)); }, ms);
    waiting.set(id, (m) => { clearTimeout(timer); m.error ? reject(new Error(m.error.message || 'MCP error')) : resolve(m.result); });
    proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  proc.on('exit', () => { for (const w of waiting.values()) w({ error: { message: 'Studio MCP exited' } }); waiting.clear(); });
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'my-office-video', version: '1' } });
  proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  return {
    async call(name, args = {}, ms) {
      const r = await rpc('tools/call', { name, arguments: args }, ms);
      const text = (r?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
      if (r?.isError) throw new Error(text || `${name} failed`);
      return text;
    },
    /** the whole tool result: { content: [{ type: 'text' | 'image', … }], isError } (screen_capture returns images) */
    raw: (name, args = {}, ms) => rpc('tools/call', { name, arguments: args }, ms),
    close: () => { try { proc.stdin.end(); proc.kill(); } catch { /* gone */ } },
  };
}

/** The Studio windows the MCP can reach: [{ id, name }] (empty when Studio is closed or its MCP is off). */
export async function listStudios(exe, opts) {
  const s = await connectStudio(exe, opts);
  try {
    const j = JSON.parse(await s.call('list_roblox_studios'));
    return (j.studios || []).map((x) => ({ id: String(x.id), name: String(x.name || x.id) }));
  } finally { s.close(); }
}

// Luau run in Studio's edit DataModel. Camera moves yield every frame, so Studio stays responsive.
const v3 = (a) => `Vector3.new(${a.map(Number).join(',')})`;
export const luau = {
  marker: (on) => `local sg = game:GetService("StarterGui")
local old = sg:FindFirstChild("OfficeFilmMarker") if old then old:Destroy() end
${on ? `local g = Instance.new("ScreenGui") g.Name = "OfficeFilmMarker" g.IgnoreGuiInset = true g.DisplayOrder = 1e6
local f = Instance.new("Frame") f.Size = UDim2.fromScale(1, 1) f.BackgroundColor3 = Color3.fromRGB(255, 0, 255) f.BorderSizePixel = 0 f.Parent = g
g.Parent = sg` : ''}
game:GetService("Selection"):Set({})
return "ok"`,
  place: (cam) => `local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable
c.CFrame = CFrame.lookAt(${v3(cam.pos)}, ${v3(cam.lookAt)}) return "ok"`,
  move: (from, to, seconds) => `local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable
local a, b = CFrame.lookAt(${v3(from.pos)}, ${v3(from.lookAt)}), CFrame.lookAt(${v3(to.pos)}, ${v3(to.lookAt)})
local t0, d = os.clock(), ${Number(seconds)}
while true do
  local k = math.min(1, (os.clock() - t0) / d)
  local e = k * k * (3 - 2 * k)
  c.CFrame = a:Lerp(b, e)
  if k >= 1 then break end
  task.wait()
end
return "ok"`,
};

// FFmpeg's gdigrab: one desktop frame as raw RGB, to find the magenta viewport marker
function grabDesktop() {
  const probe = spawnSyncText('ffmpeg', ['-hide_banner', '-f', 'gdigrab', '-i', 'desktop', '-frames:v', '1', '-f', 'null', '-']);
  const m = /, (\d+)x(\d+)/.exec(probe);
  if (!m) throw new Error('could not read the desktop size from ffmpeg');
  const [w, h] = [Number(m[1]), Number(m[2])];
  const raw = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-i', 'desktop', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: w * h * 3 + 1024, windowsHide: true });
  return { w, h, raw };
}
function spawnSyncText(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });   // (ffmpeg reports on stderr, even on success)
  return `${r.stdout || ''}${r.stderr || ''}`;
}

/** The bounding box of the solid magenta area in an RGB frame, even-sized for H.264. null if there is none. */
export function findMagenta({ w, h, raw }, minPixels = 10_000) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 3;
      if (raw[i] > 235 && raw[i + 1] < 25 && raw[i + 2] > 235) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (n * 4 < minPixels) return null;
  const width = (x1 - x0 + 2) & ~1, height = (y1 - y0 + 2) & ~1;
  return { x: x0, y: y0, width, height };
}

function startRecording(box, out) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'gdigrab', '-framerate', String(FPS), '-offset_x', String(box.x), '-offset_y', String(box.y),
    '-video_size', `${box.width}x${box.height}`, '-i', 'desktop', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let err = ''; p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((resolve) => p.on('exit', (code) => resolve({ code, err })));
  return { stop: async () => { p.stdin.write('q'); p.stdin.end(); return done; } };
}

const pickStudio = async (s, wanted) => {
  const list = JSON.parse(await s.call('list_roblox_studios')).studios || [];
  if (!list.length) throw new Error('No Roblox Studio window is connected: open Studio with a place, and keep its MCP on.');
  return String((wanted && list.find((x) => String(x.id) === String(wanted))) ? wanted : list[0].id);
};

export async function shoot(shotsFile) {
  const dir = path.dirname(path.resolve(shotsFile)), plan = JSON.parse(fs.readFileSync(shotsFile, 'utf8'));
  fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const s = await connectStudio();
  try {
    const studio_id = await pickStudio(s, plan.studio);
    const run = (code, ms = 120_000) => s.call('execute_luau', { studio_id, datamodel_type: 'Edit', code }, ms);
    // where the viewport is on screen: show a magenta marker over it, grab the desktop, remove the marker
    await run(luau.marker(true));
    await new Promise((r) => setTimeout(r, 700));
    const box = findMagenta(grabDesktop());
    await run(luau.marker(false));
    if (!box) throw new Error('Could not find the Studio viewport on screen: is Studio visible (not minimized or covered)?');
    fs.writeFileSync(path.join(dir, 'viewport.json'), JSON.stringify(box));
    for (const shot of plan.shots) {
      await run(luau.place(shot.from));
      await new Promise((r) => setTimeout(r, 400));   // (let the frame settle before recording starts)
      const rec = startRecording(box, path.join(dir, 'shots', `${shot.id}.mp4`));
      await new Promise((r) => setTimeout(r, 300));
      await run(luau.move(shot.from, shot.to || shot.from, shot.seconds), (shot.seconds + 60) * 1000);
      const r = await rec.stop();
      if (r.code) throw new Error(`recording ${shot.id} failed: ${r.err.slice(0, 300)}`);
      process.stdout.write(`shot ${shot.id} done\n`);
    }
    return box;
  } finally { s.close(); }
}

// drawtext needs ":" "'" "\" "%" escaped; text goes through a file so any language and quote is safe
const fontFile = () => ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arial.ttf'].find((f) => fs.existsSync(f));
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

export async function assemble(shotsFile) {
  const dir = path.dirname(path.resolve(shotsFile)), plan = JSON.parse(fs.readFileSync(shotsFile, 'utf8'));
  const font = fontFile(), parts = [];
  for (const shot of plan.shots) {
    const src = path.join(dir, 'shots', `${shot.id}.mp4`), out = path.join(dir, 'shots', `${shot.id}.captioned.mp4`);
    if (!fs.existsSync(src)) throw new Error(`missing ${src}: run "shoot" first`);
    // the recording starts ~0.3 s before the move: cut it to the shot's length, from that point
    const vf = ['scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1'];
    if (shot.caption && font) {
      const txt = path.join(dir, 'shots', `${shot.id}.caption.txt`); fs.writeFileSync(txt, shot.caption);
      vf.push(`drawtext=fontfile='${esc(font)}':textfile='${esc(txt)}':fontcolor=white:fontsize=34:borderw=3:bordercolor=black@0.8:x=(w-text_w)/2:y=h-text_h-48:line_spacing=8`);
    }
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.3', '-i', src, '-t', String(shot.seconds), '-vf', vf.join(','), '-r', String(FPS),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', out], { windowsHide: true });
    parts.push(out);
  }
  const list = path.join(dir, 'shots', 'list.txt');
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  const voice = path.join(dir, 'voice.mp3'), final = path.join(dir, 'final.mp4');
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list];
  if (fs.existsSync(voice)) args.push('-i', voice, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest');
  else args.push('-c', 'copy');
  execFileSync('ffmpeg', [...args, final], { windowsHide: true });
  return final;
}

// run as a command (not when imported by the office server)
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [cmd, file] = process.argv.slice(2);
  const fail = (e) => { console.error(`studio-film: ${e.message || e}`); process.exit(1); };
  if (cmd === 'studios') listStudios().then((l) => console.log(JSON.stringify(l, null, 2))).catch(fail);
  else if (cmd === 'shoot' && file) shoot(file).then((b) => console.log(`all shots recorded (viewport ${b.width}x${b.height})`)).catch(fail);
  else if (cmd === 'assemble' && file) assemble(file).then((f) => console.log(`saved ${f}`)).catch(fail);
  else fail(new Error('usage: node studio-film.mjs studios | shoot shots.json | assemble shots.json'));
}
