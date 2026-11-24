import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS } from '../../src/i18n/index.js';
import { KINDS, AGENTS, recommendFor, agentName } from '../../src/office/ui/task-guide.js';

const has = (dict, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), dict) !== undefined;

test('every task kind recommends an agent the sheet can start', () => {
  const ids = new Set(AGENTS.map((a) => a.id));
  for (const k of KINDS) assert.ok(ids.has(k.agent), `${k.id} -> ${k.agent}`);
  assert.equal(recommendFor('fix'), 'claude');
  assert.equal(recommendFor('tests'), 'codex-cli');
  assert.equal(recommendFor('explain'), 'antigravity');
  assert.equal(recommendFor('unknown'), 'claude');
  assert.equal(agentName('codex-cli'), 'Codex CLI');
});

test('every guide string exists in English and Vietnamese', () => {
  const keys = [
    ...['step1', 'step2', 'step3', 'step4', 'tip', 'recommended', 'startedBy', 'advanced', 'helpTitle', 'colAi', 'colBest', 'colHow', 'modelsTitle', 'disclaimer'],
    ...KINDS.flatMap((k) => [`kinds.${k.id}`, `templates.${k.id}`, `why.${k.id}`]),
    ...AGENTS.flatMap((a) => [`agents.${a.key}.good`, `agents.${a.key}.how`]),
    ...['opus', 'sonnet', 'haiku'].map((m) => `models.${m}`),
  ].map((k) => `chat.task.guide.${k}`);
  for (const lang of ['en', 'vi']) {
    const missing = keys.filter((k) => !has(LANGS[lang].dict, k));
    assert.deepEqual(missing, [], `${lang} is missing guide strings`);
  }
});

test('templates leave … blanks for the user to fill in, except the ready-made review', () => {
  for (const lang of ['en', 'vi']) {
    for (const k of KINDS.filter((x) => x.id !== 'review')) {
      assert.ok(LANGS[lang].dict.chat.task.guide.templates[k.id].includes('…'), `${lang} ${k.id}`);
    }
  }
});
