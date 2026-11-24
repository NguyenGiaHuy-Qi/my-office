// The beginner's path through "Give work" (task-sheet.js): pick what you need, get a description to fill in, and the
// AI that suits it. Recommendations follow how each agent runs from this office, not benchmarks:
// Claude Code edits the folder itself (risky commands ask first); Codex CLI works on its own Git copy (worktree), so
// nothing changes until you take its changes; Antigravity answers in text.
import { el } from '../core/env.js';
import { t as tr } from '../../i18n/index.js';

export const KINDS = [
  { id: 'fix', icon: '🐞', agent: 'claude' },
  { id: 'feature', icon: '✨', agent: 'claude' },
  { id: 'review', icon: '🔍', agent: 'claude' },
  { id: 'tests', icon: '🧪', agent: 'codex-cli' },
  { id: 'refactor', icon: '🧹', agent: 'codex-cli' },
  { id: 'explain', icon: '💬', agent: 'antigravity' },
  { id: 'plan', icon: '🗺️', agent: 'antigravity' },
];

// key: the i18n name (chat.task.guide.agents.<key>)
export const AGENTS = [
  { id: 'claude', key: 'claude', name: 'Claude Code' },
  { id: 'codex-cli', key: 'codex', name: 'Codex CLI' },
  { id: 'antigravity', key: 'antigravity', name: 'Antigravity' },
];

export const recommendFor = (kindId) => KINDS.find((k) => k.id === kindId)?.agent || 'claude';
export const agentName = (id) => AGENTS.find((a) => a.id === id)?.name || id;

/** "Which AI is good for what?": a folded table of the three agents, then Claude's own model choices. */
export function guideTable() {
  const box = el('details', 'zc-guide-help');
  box.append(el('summary', null, `💡 ${tr('chat.task.guide.helpTitle')}`));
  const table = el('table', 'zc-guide-table'), head = el('tr');
  for (const h of ['colAi', 'colBest', 'colHow']) head.append(el('th', null, tr(`chat.task.guide.${h}`)));
  table.append(head);
  for (const a of AGENTS) {
    const row = el('tr');
    const kinds = KINDS.filter((k) => k.agent === a.id).map((k) => `${k.icon} ${tr(`chat.task.guide.kinds.${k.id}`)}`).join(', ');
    row.append(el('td', null, a.name), el('td', null, kinds), el('td', null, tr(`chat.task.guide.agents.${a.key}.how`)));
    table.append(row);
  }
  box.append(table, el('p', 'zc-task-note', tr('chat.task.guide.modelsTitle')));
  const models = el('ul', 'zc-guide-models');
  for (const m of ['opus', 'sonnet', 'haiku']) models.append(el('li', null, tr(`chat.task.guide.models.${m}`)));
  box.append(models, el('p', 'zc-task-note', tr('chat.task.guide.disclaimer')));
  return box;
}
