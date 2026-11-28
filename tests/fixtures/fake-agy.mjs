// Stand-in for agy.exe in tests: speaks the verified stream-json print format and the ACP JSON-RPC subset.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');

if (args[0] === 'acp') {
  let buf = '', seq = 1000;
  const waiting = new Map();
  const send = (o) => out({ jsonrpc: '2.0', ...o });
  const update = (sessionId, u) => send({ method: 'session/update', params: { sessionId, update: u } });
  process.stdin.on('data', async (c) => {
    buf += c; const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.trim()) continue;
      const m = JSON.parse(l);
      if (m.id != null && !m.method) { waiting.get(m.id)?.(m.result); waiting.delete(m.id); continue; }
      if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: 'Fake ACP', version: '0.0.1' } } });
      else if (m.method === 'session/new') send({ id: m.id, result: { sessionId: 'sess-fake-1' } });
      else if (m.method === 'session/load') { update(m.params.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'REPLAYED-HISTORY' } }); send({ id: m.id, result: null }); }
      else if (m.method === 'session/cancel') { /* notification */ }
      else if (m.method === 'session/prompt') {
        const sid = m.params.sessionId, text = m.params.prompt[0].text;
        if (text.includes('CRASH')) process.exit(3);
        let answer = 'ok';
        if (text.includes('PERM')) {
          const id = ++seq;
          const result = await new Promise((r) => { waiting.set(id, r); send({ id, method: 'session/request_permission', params: { sessionId: sid, toolCall: { toolCallId: 't1', kind: 'execute', title: 'rm -rf build' }, options: [{ optionId: 'yes', kind: 'allow_once', name: 'Allow' }, { optionId: 'no', kind: 'reject_once', name: 'Reject' }] } }); });
          answer = result?.outcome?.optionId || 'cancelled';
        }
        fs.writeFileSync(path.join(process.cwd(), 'acp-made.txt'), text);
        update(sid, { sessionUpdate: 'tool_call', toolCallId: 'w1', name: 'write_file', status: 'completed', locations: [{ path: path.join(process.cwd(), 'acp-made.txt') }] });
        update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `ACP:${answer}` } });
        send({ id: m.id, result: { stopReason: 'end_turn', usage: { totalTokens: 7 } } });
      } else send({ id: m.id, error: { code: -32601, message: 'nope' } });
    }
  });
} else {
  const prompt = args[args.indexOf('-p') + 1] || '';
  const conv = args.includes('--conversation') ? args[args.indexOf('--conversation') + 1] : 'c0ffee00-0000-4000-8000-000000000001';
  const logFile = args.includes('--log-file') ? args[args.indexOf('--log-file') + 1] : null;
  // real agy 1.5.18 sequence for a --remote-control print run: saved default off, session connects, closes at the end
  if (logFile) fs.writeFileSync(logFile, [
    'I1128 15:40:00.1 1 server.go:5278] [RemoteControl] RemoteControlEnabled value: false',
    'I1128 15:40:00.2 1 remote_control_v2.go:2102] [remote-control-fd656f97-4439-4b11-925e-289982bb8875-v2] Starting V2 remote control connection to: https://x:443',
    'I1128 15:40:00.3 1 remote_control_v2.go:2234] [remote-control-fd656f97-4439-4b11-925e-289982bb8875-v2] Connection status: Connected',
    'I1128 15:40:17.5 1 remote_control_v2.go:2250] [remote-control-fd656f97-4439-4b11-925e-289982bb8875-v2] Connection loop exited: context canceled',
  ].join('\n') + '\n');
  out({ event: 'init', conversation_id: conv, init: { cwd: process.cwd(), tools: ['write_file'] } });
  if (prompt.includes('SLOW')) await new Promise((r) => setTimeout(r, 60_000));
  if (prompt.includes('FAIL')) { process.stderr.write('boom: model unavailable\n'); process.exit(2); }
  if (prompt.includes('DENIED')) {
    process.stderr.write('jetski: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied.\n');
    out({ event: 'step_update', step_update: { conversation_id: conv, step_index: 1, state: 'ERROR', step_type: 'tool', tool_name: 'run_command', tool_info: { parameters: {} } } });
    out({ event: 'result', result: { conversation_id: conv, status: 'SUCCESS', response: '', denied_actions: [{ action: 'command', display_name: 'Bash' }] } });
    process.exit(0);
  }
  // the model mangling its path: lands next to, not inside, the worktree
  const file = prompt.includes('OUTSIDE') ? path.join(path.dirname(process.cwd()), `stray-${process.pid}.txt`) : path.join(process.cwd(), prompt.includes('SECOND') ? 'second.txt' : 'made.txt');
  fs.writeFileSync(file, `${prompt}\nargs:${args.join(' ')}`);
  out({ event: 'step_update', step_update: { conversation_id: conv, step_index: 1, state: 'DONE', step_type: 'tool', tool_name: 'write_file', tool_info: { name: 'write_file', parameters: { Path: file } } } });
  out({ event: 'step_update', step_update: { conversation_id: conv, step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'DONE' } });
  out({ event: 'result', result: { conversation_id: conv, status: 'SUCCESS', response: 'DONE\n', duration_seconds: 0.1, num_turns: 1, usage: { total_tokens: 5 } } });
}
