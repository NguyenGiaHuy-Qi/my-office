// Normalizes Antigravity CLI output (verified against agy 1.5.16):
//   --output-format json         -> one object {conversation_id, status, response, usage, duration_seconds, num_turns}
//   --output-format stream-json  -> NDJSON {event:"init"|"step_update"|"result", ...}
// and ACP `session/update` notifications into one small event shape the office stores and shows.

const EDIT_TOOL = /write|edit|replace|create|delete|remove|move|rename|patch/i;
const PATH_KEYS = ['Path', 'path', 'TargetFile', 'AbsolutePath', 'File', 'file_path', 'filePath'];

// ACP reports Windows paths as "/C:/..."; give them back their drive form
export const normalizePath = (p) => String(p).replace(/^\/([A-Za-z]:[\\/])/, '$1');
const pathsOf = (params) => {
  if (!params || typeof params !== 'object') return [];
  return PATH_KEYS.map((k) => params[k]).filter((v) => typeof v === 'string' && v).map(normalizePath);
};
const FAILED = new Set(['ERROR', 'failed', 'FAILED']);

// Every path must stay inside root (case-insensitive on Windows). Returns the ones that escaped.
export function outsidePaths(root, paths) {
  const fold = (s) => (process.platform === 'win32' ? s.toLowerCase().replace(/\//g, '\\') : s);
  const r = fold(String(root || '').replace(/[\\/]+$/, ''));
  return [...new Set(paths)].filter((p) => { const f = fold(normalizePath(p)); return !(f === r || f.startsWith(r + (process.platform === 'win32' ? '\\' : '/'))); });
}

export function parseLine(line) {
  const s = String(line || '').trim();
  if (!s) return null;
  let o;
  try { o = JSON.parse(s); } catch { return { type: 'raw', text: s.slice(0, 2000) }; }
  if (!o || typeof o !== 'object') return { type: 'raw', text: s.slice(0, 2000) };
  if (o.event === 'init') return { type: 'init', conversationId: o.conversation_id || null, cwd: o.init?.cwd || null, model: o.init?.model || null, tools: (o.init?.tools || []).length };
  if (o.event === 'result') return resultEvent(o.result || {});
  if (o.event === 'step_update') {
    const u = o.step_update || {};
    const base = { conversationId: u.conversation_id || null, stepIndex: u.step_index, state: u.state };
    if (u.step_type === 'tool') {
      const params = u.tool_info?.parameters || {};
      const tool = u.tool_name || u.tool_info?.name || 'tool';
      return { type: 'tool', ...base, tool, paths: pathsOf(params), edits: EDIT_TOOL.test(tool) };
    }
    if (u.text_delta != null) return { type: 'text', ...base, text: String(u.text_delta), usage: u.usage || null };
    return { type: 'step', ...base, stepType: u.step_type || null, usage: u.usage || null };
  }
  // plain --output-format json
  if ('conversation_id' in o && 'status' in o) return resultEvent(o);
  return { type: 'raw', text: s.slice(0, 2000) };
}

function resultEvent(r) {
  return {
    type: 'result',
    conversationId: r.conversation_id || null,
    status: r.status || null,
    ok: r.status === 'SUCCESS',
    response: typeof r.response === 'string' ? r.response : '',
    usage: r.usage || null,
    durationSeconds: r.duration_seconds ?? null,
    turns: r.num_turns ?? null,
    // headless agy cannot prompt, so it auto-denies e.g. shell commands and lists them here
    deniedActions: Array.isArray(r.denied_actions) ? r.denied_actions.map((d) => d?.display_name || d?.action || 'action') : [],
  };
}

// ACP session/update -> same event shape.
export function normalizeAcpUpdate(update = {}) {
  const kind = update.sessionUpdate;
  const text = update.content?.type === 'text' ? String(update.content.text || '') : '';
  if (kind === 'agent_message_chunk') return { type: 'text', text };
  if (kind === 'agent_thought_chunk') return { type: 'thought', text: text.slice(0, 2000) };
  if (kind === 'tool_call' || kind === 'tool_call_update') {
    const tool = update.name || update.title || update.kind || 'tool';
    const locs = (update.locations || []).map((l) => l?.path).filter(Boolean).map(normalizePath);
    return { type: 'tool', toolCallId: update.toolCallId, tool, state: update.status || null, paths: locs.length ? locs : pathsOf(update.args || update.rawInput), edits: EDIT_TOOL.test(tool) || update.kind === 'edit' };
  }
  if (kind === 'usage_update') return { type: 'usage', used: update.used, size: update.size };
  if (kind === 'session_info_update') return { type: 'info', title: update.title || null };
  if (kind === 'plan') return { type: 'plan', entries: (update.entries || []).length };
  return { type: 'step', stepType: kind || 'unknown' };
}

// Folds events into the turn summary the office keeps.
export function createAccumulator() {
  let conversationId = null, result = null, text = '', failedTools = 0;
  const tools = [], files = new Set();
  return {
    push(e) {
      if (!e) return;
      if (e.conversationId && !conversationId) conversationId = e.conversationId;
      if (e.type === 'text') text += e.text;
      if (e.type === 'tool' && FAILED.has(e.state)) failedTools++;
      else if (e.type === 'tool' && ['DONE', 'completed'].includes(e.state)) {
        tools.push(e.tool);
        if (e.edits) e.paths.forEach((p) => files.add(p));
      }
      if (e.type === 'result') result = e;
    },
    summary() {
      return {
        conversationId: result?.conversationId || conversationId,
        status: result?.status || null,
        ok: result ? result.ok : null,
        response: result?.response || text,
        usage: result?.usage || null,
        durationSeconds: result?.durationSeconds ?? null,
        deniedActions: result?.deniedActions || [],
        failedTools,
        toolCalls: tools.length,
        tools: [...new Set(tools)],
        filesTouched: [...files],
      };
    },
  };
}

// Reads this run's own --log-file for Remote Control state (agy 1.5.18 format, verified live). The connection itself is
// logged by remote_control_v2.go as "[remote-control-<instance>-v2] Connection status: Connected"; the [RemoteControl]
// lines only carry the saved default (RemoteControlEnabled, which --remote-control overrides for the session) and
// Google's server flag. Only a positive connection line counts as connected.
export function parseRemoteControlLog(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.includes('[RemoteControl]') || /\[remote-control-[\w-]+\]/.test(l));
  if (!lines.length) return { state: 'unknown', reason: 'No Remote Control log lines', last: null };
  const last = lines.at(-1).replace(/^.*?\[(?:RemoteControl|remote-control-[\w-]+)\]\s*/, '');
  let user = null, flag = null, connected = false, ever = false, instance = null, viewerAttached = false;
  // every prompt the agent server accepts, local or from the browser view, logs its conversation (cascade) id
  const prompts = [...String(text || '').matchAll(/^\w\d{4} (\d\d:\d\d:\d\d)\S*.*SEND_USER_CASCADE_MESSAGE.*?cascade_id:([0-9a-f-]{36})/gm)].map((m) => ({ at: m[1], conversationId: m[2] }));
  for (const l of lines) {
    const u = l.match(/RemoteControlEnabled value: (true|false)/); if (u) user = u[1] === 'true';
    if (/remote-control-setting-enabled Mendel flag is off/.test(l)) flag = false;
    const m = l.match(/remote-control-setting-enabled=(true|false)/); if (m) flag = m[1] === 'true';
    const id = l.match(/\[remote-control-([\w-]+?)(?:-v\d+)?\]/); if (id) instance = id[1];
    if (/Connection status: Connected/.test(l)) connected = ever = true;
    // a browser view opening this session upgrades the tunnel to WebRTC (verified live, agy 1.5.19)
    if (/upgraded to authenticated WebRTC DataChannel/.test(l)) viewerAttached = true;
    if (/Connection loop exited|Connection ended|OnClose callback|Deleted session instance/.test(l)) connected = false;
  }
  const out = connected ? { state: 'connected', reason: null, last }
    : ever ? { state: 'ended', reason: 'Was connected; the remote instance closed when the run ended', last }
      : flag === false ? { state: 'disconnected', reason: 'Remote Control is not enabled for this account by Antigravity (server flag off)', last }
        : { state: 'unverified', reason: user === false ? 'No connection line yet (saved default RemoteControlEnabled=false; --remote-control overrides it per session)' : last, last };
  // the dashboard addresses the session as "<instance>-v2"; "/r/<instance>" alone shows "Instance unavailable" (verified live)
  const url = instance ? `https://antigravity.google.com/r/${instance}-v2` : null;
  Object.assign(out, { userSetting: user, serverFlag: flag, everConnected: ever, instance, url, viewerAttached, prompts });
  return out;
}

export function parseRemoteControlStatus(text) {
  const s = String(text || '');
  const status = s.match(/Daemon status:\s*(.+)/i)?.[1]?.trim() || 'unknown';
  const instance = s.match(/Instance name:\s*(.+)/i)?.[1]?.trim() || null;
  return { daemon: status, registered: !/not registered|unknown/i.test(status), running: /running|connected|started/i.test(status), instanceName: instance && !/not assigned/i.test(instance) ? instance : null, raw: s.trim().slice(0, 500) };
}
