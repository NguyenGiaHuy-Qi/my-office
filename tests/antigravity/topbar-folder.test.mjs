import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAIRS, nextState, setup as setupDrawerSwitch } from '../../src/office/ui/drawer-switch.js';
import { setup as setupTopMenu } from '../../src/office/ui/top-menu.js';
import { pickFolder } from '../../server/antigravity/folder-picker.mjs';
import { handleAntigravityRoutes } from '../../server/antigravity/api.mjs';
import enUi from '../../src/i18n/locales/en/ui.js';
import viUi from '../../src/i18n/locales/vi/ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function fakeHttp(method, pathname, { body = null, loopback = true, authorized = true, sameOrigin = true, contentType = 'application/json' } = {}) {
  const req = { method, headers: { 'content-type': contentType } };
  const res = {};
  return {
    req,
    res,
    ctx: {
      url: new URL(`http://127.0.0.1:4330${pathname}`),
      isLoopback: () => loopback,
      sameOriginOf: () => sameOrigin,
      authorized: () => authorized,
      readJson: async () => body,
      json: (r, code, data) => { r.code = code; r.data = data; },
    },
  };
}

test('1. drawer-switch nextState enforces single open drawer and syncs PAIRS and btn-more', () => {
  assert.equal(Object.keys(PAIRS).length, 8);

  const s1 = nextState(['dr-control', 'dr-tools'], 'dr-dev');
  assert.deepEqual(s1.open, ['dr-dev']);
  assert.deepEqual(s1.close.sort(), ['dr-control', 'dr-tools']);
  assert.equal(s1.pressed['btn-dev'], true);
  assert.equal(s1.pressed['btn-control'], false);
  assert.equal(s1.pressed['btn-tools'], false);
  assert.equal(s1.morePressed, false);

  const s2 = nextState(['dr-dev'], 'dr-antigravity');
  assert.deepEqual(s2.open, ['dr-antigravity']);
  assert.deepEqual(s2.close, ['dr-dev']);
  assert.equal(s2.pressed['btn-antigravity'], true);
  assert.equal(s2.pressed['btn-dev'], false);
  assert.equal(s2.morePressed, true);

  const s3 = nextState([], null);
  assert.deepEqual(s3.open, []);
  assert.deepEqual(s3.close, []);
  assert.equal(s3.morePressed, false);
});

test('2. compact TopBar groups 7 overflow items into #pop-more and fixes missing icons & placeholders', () => {
  const topBar = readText('src/components/office/TopBar.tsx');
  const devDrawer = readText('src/components/office/DevDrawer.tsx');
  const agyDrawer = readText('src/components/office/AntigravityDrawer.tsx');
  const iconsSrc = readText('src/office/ui/icons.js');

  const menuStart = topBar.indexOf('id="pop-more"');
  assert.ok(menuStart > 0);
  const beforeMenu = topBar.slice(0, menuStart);
  const inMenu = topBar.slice(menuStart, topBar.indexOf('<SettingsPanel', menuStart));

  for (const kept of ['btn-plan', 'btn-mac', 'btn-chat', 'btn-dev', 'btn-more']) {
    assert.ok(beforeMenu.includes(`id="${kept}"`), `expected ${kept} on top bar`);
  }
  for (const keptAfter of ['btn-look', 'btn-phone-top', 'btn-night']) {
    assert.ok(topBar.includes(`id="${keptAfter}"`), `expected ${keptAfter} on top bar`);
  }
  for (const grouped of ['btn-antigravity', 'btn-control', 'btn-orch-workspace', 'btn-autonomous-workspace', 'btn-reliability-workspace', 'btn-tools', 'btn-replay', 'btn-studio']) {
    assert.ok(inMenu.includes(`id="${grouped}"`), `expected ${grouped} inside #pop-more`);
    assert.ok(!beforeMenu.includes(`id="${grouped}"`), `${grouped} should not duplicate outside #pop-more`);
  }

  assert.equal((inMenu.match(/role="menuitem"/g) || []).length, 8);

  // Check every data-icon used exists in icons.js (including folder)
  const iconNames = new Set([...iconsSrc.matchAll(/^\s{2}([a-z0-9_]+):/gm)].map((m) => m[1]));
  assert.ok(iconNames.has('folder'));
  for (const src of [topBar, devDrawer, agyDrawer]) {
    for (const [, name] of src.matchAll(/data-icon="([a-z0-9_]+)"/g)) {
      assert.ok(iconNames.has(name), `missing icon "${name}" in icons.js`);
    }
  }

  // Placeholders use JSX string expression (single backslash in rendered HTML) + browse buttons exist
  assert.ok(!devDrawer.includes('placeholder="D:\\\\'));
  assert.ok(!agyDrawer.includes('placeholder="D:\\\\'));
  // the Development form defaults to My Office itself, so its folder is optional
  assert.ok(devDrawer.includes('placeholder="my-office (default)"'));
  assert.ok(devDrawer.includes('data-pick-for="dev-dir"'));
  assert.ok(agyDrawer.includes('data-pick-for="agy-run-dir"'));
  assert.ok(agyDrawer.includes('data-pick-for="agy-pipe-dir"'));

  // i18n keys exist for both English and Vietnamese
  for (const dict of [enUi, viUi]) {
    assert.ok(dict.topBar.dev);
    assert.ok(dict.topBar.more);
    assert.ok(dict.topBar.moreTitle);
    for (const key of ['antigravity', 'control', 'orchestration', 'autonomous', 'reliability', 'tools', 'replay', 'studio']) {
      assert.ok(dict.topBar.menu?.[key]?.name);
      assert.ok(dict.topBar.menu?.[key]?.desc);
    }
  }
  assert.equal(viUi.topBar.menu.control.name, 'Điều khiển agent');
  assert.equal(viUi.topBar.menu.orchestration.name, 'Điều phối nhiều agent');
  assert.equal(viUi.topBar.menu.autonomous.name, 'Tự vận hành');
  assert.equal(viUi.topBar.menu.reliability.name, 'Độ ổn định');
  assert.equal(viUi.topBar.more, 'Khác');
  assert.equal(enUi.topBar.more, 'More');
});

test('3. five drawer view toggles derive aria-pressed from !drawer.hidden instead of !isHidden', () => {
  const files = [
    'src/office/ui/control-view.js',
    'src/office/ui/orchestration-view.js',
    'src/office/ui/autonomous-view.js',
    'src/office/ui/reliability-view.js',
    'src/office/ui/tools-view.js',
  ];
  for (const rel of files) {
    const src = readText(rel);
    assert.ok(src.includes('String(!drawer.hidden)'), `${rel} should sync aria-pressed from !drawer.hidden`);
    assert.ok(!src.includes("setAttribute('aria-pressed', String(!isHidden))"), `${rel} still has inverted !isHidden`);
  }
});

test('4. pickFolder (win32) uses constant script, passes initial only via env, and handles select/cancel', async () => {
  const calls = [];
  const fakeExec = async (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { stdout: 'D:\\selected\\project\r\n' };
  };
  const unsafeInitial = 'C:\\bad"; Remove-Item -Recurse #';
  const res = await pickFolder({ initial: unsafeInitial, platform: 'win32', exec: fakeExec });

  assert.deepEqual(res, { cancelled: false, path: 'D:\\selected\\project', isGitRepo: false });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].cmd.toLowerCase().includes('powershell'));
  assert.equal(calls[0].opts.env.MYOFFICE_PICK_INITIAL, unsafeInitial);
  assert.ok(!calls[0].args.join(' ').includes('Remove-Item'));

  const cancelRes = await pickFolder({
    platform: 'win32',
    exec: async () => ({ stdout: '' }),
  });
  assert.deepEqual(cancelRes, { cancelled: true, path: null, isGitRepo: false });
});

test('5. pickFolder handles darwin/linux cancellation and throws unsupported on unknown platform or missing tools', async () => {
  const macCancel = await pickFolder({
    initial: '/Users/dev/repo',
    platform: 'darwin',
    exec: async (cmd, args) => {
      assert.equal(cmd, 'osascript');
      assert.equal(args[0], '-e');
      assert.equal(args[2], '/Users/dev/repo');
      throw Object.assign(new Error('execution error: User canceled. (-128)'), { code: 1 });
    },
  });
  assert.deepEqual(macCancel, { cancelled: true, path: null, isGitRepo: false });

  const linuxPicked = await pickFolder({
    initial: '/home/dev/repo',
    platform: 'linux',
    exec: async (cmd) => {
      if (cmd === 'zenity') throw Object.assign(new Error('spawn zenity ENOENT'), { code: 'ENOENT' });
      assert.equal(cmd, 'kdialog');
      return { stdout: '/home/dev/chosen\n' };
    },
  });
  assert.deepEqual(linuxPicked, { cancelled: false, path: '/home/dev/chosen', isGitRepo: false });

  await assert.rejects(
    () => pickFolder({
      platform: 'linux',
      exec: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); },
    }),
    (err) => err.code === 'unsupported',
  );

  await assert.rejects(
    () => pickFolder({ platform: 'freebsd', exec: async () => ({ stdout: '' }) }),
    (err) => err.code === 'unsupported',
  );
});

test('6. POST /api/antigravity/pick-folder returns chosen path or cancelled status', async () => {
  let receivedInitial;
  const { req, res, ctx } = fakeHttp('POST', '/api/antigravity/pick-folder', { body: { initial: 'D:\\repo' } });
  const handled = await handleAntigravityRoutes(req, res, {
    ...ctx,
    pickFolder: async ({ initial }) => {
      receivedInitial = initial;
      return { cancelled: false, path: 'D:\\repo\\sub' };
    },
  });
  assert.equal(handled, true);
  assert.equal(receivedInitial, 'D:\\repo');
  assert.equal(res.code, 200);
  assert.deepEqual(res.data, { ok: true, cancelled: false, path: 'D:\\repo\\sub' });

  const c = fakeHttp('POST', '/api/antigravity/pick-folder', { body: {} });
  await handleAntigravityRoutes(c.req, c.res, {
    ...c.ctx,
    pickFolder: async () => ({ cancelled: true, path: null }),
  });
  assert.equal(c.res.code, 200);
  assert.deepEqual(c.res.data, { ok: true, cancelled: true, path: null });
});

test('7. POST /api/antigravity/pick-folder returns 501 on unsupported and 403 on unauthorized/non-loopback', async () => {
  const unsup = fakeHttp('POST', '/api/antigravity/pick-folder', { body: {} });
  await handleAntigravityRoutes(unsup.req, unsup.res, {
    ...unsup.ctx,
    pickFolder: async () => { throw Object.assign(new Error('No dialog tool'), { code: 'unsupported' }); },
  });
  assert.equal(unsup.res.code, 501);
  assert.equal(unsup.res.data.code, 'unsupported');

  const remote = fakeHttp('POST', '/api/antigravity/pick-folder', { body: {}, loopback: false });
  await handleAntigravityRoutes(remote.req, remote.res, {
    ...remote.ctx,
    pickFolder: async () => ({ cancelled: false, path: 'D:\\x' }),
  });
  assert.equal(remote.res.code, 403);
});

test('8. (G1) pickFolder checks .git presence (isGitRepo) and folder-pick.js warns on non-git folder', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pick-git-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const nonGit = await pickFolder({ platform: 'win32', exec: async () => ({ stdout: tmp }) });
  assert.deepEqual(nonGit, { cancelled: false, path: tmp, isGitRepo: false });

  fs.mkdirSync(path.join(tmp, '.git'));
  const gitRepo = await pickFolder({ platform: 'win32', exec: async () => ({ stdout: tmp }) });
  assert.deepEqual(gitRepo, { cancelled: false, path: tmp, isGitRepo: true });

  const fpSrc = readText('src/office/ui/folder-pick.js');
  assert.ok(fpSrc.includes("if (j.isGitRepo === false) toast('Thư mục này chưa phải git repository — tác vụ cần một git repo')"));
});

test('9. (G2) pickFolder rejects concurrent call with code busy and releases guard in finally', async () => {
  let release;
  const first = pickFolder({
    platform: 'win32',
    exec: () => new Promise((resolve) => { release = resolve; }),
  });

  await assert.rejects(
    () => pickFolder({ platform: 'win32', exec: async () => ({ stdout: 'D:\\other' }) }),
    (err) => err.code === 'busy',
  );

  release({ stdout: '' });
  assert.deepEqual(await first, { cancelled: true, path: null, isGitRepo: false });

  const afterErr = pickFolder({
    platform: 'win32',
    exec: async () => { throw new Error('boom'); },
  });
  await assert.rejects(() => afterErr, /boom/);

  const third = await pickFolder({
    platform: 'win32',
    exec: async () => ({ stdout: '' }),
  });
  assert.deepEqual(third, { cancelled: true, path: null, isGitRepo: false });
});

test('10. (G3) drawer-switch setup() closes via [data-close].click() or fallback hidden=true without looping', () => {
  const prevDoc = globalThis.document;
  const prevMO = globalThis.MutationObserver;
  const attrs = new Map();
  const makeEl = (id, { hidden = true, closeBtn = null } = {}) => ({
    id,
    hidden,
    querySelector: (sel) => (sel === '[data-close]' ? closeBtn : null),
    setAttribute: (k, v) => attrs.set(`${id}:${k}`, v),
  });

  let closeClicks = 0;
  let notify;
  const closeBtnDev = {
    click() {
      closeClicks += 1;
      drDev.hidden = true;
      notify?.([{ target: drDev }]);
    },
  };
  const drDev = makeEl('dr-dev', { hidden: false, closeBtn: closeBtnDev });
  const drControl = makeEl('dr-control', { hidden: true });
  const drTools = makeEl('dr-tools', { hidden: false, closeBtn: null });

  const byId = new Map([
    ['dr-dev', drDev],
    ['dr-control', drControl],
    ['dr-tools', drTools],
    ['btn-dev', makeEl('btn-dev')],
    ['btn-control', makeEl('btn-control')],
    ['btn-tools', makeEl('btn-tools')],
    ['btn-more', makeEl('btn-more')],
  ]);

  globalThis.document = { getElementById: (id) => byId.get(id) || null };
  globalThis.MutationObserver = class {
    constructor(cb) { notify = cb; }
    observe() {}
  };

  try {
    setupDrawerSwitch();
    assert.equal(closeClicks, 1);
    assert.equal(drDev.hidden, true);
    assert.equal(drTools.hidden, false);

    drControl.hidden = false;
    notify([{ target: drControl }]);

    assert.equal(drTools.hidden, true);
    assert.equal(drControl.hidden, false);
    assert.equal(attrs.get('btn-control:aria-pressed'), 'true');
    assert.equal(attrs.get('btn-dev:aria-pressed'), 'false');
    assert.equal(attrs.get('btn-tools:aria-pressed'), 'false');
    assert.equal(attrs.get('btn-more:aria-pressed'), 'true');
  } finally {
    globalThis.document = prevDoc;
    globalThis.MutationObserver = prevMO;
  }
});

test('11. (G4) pickFolder defaults timeoutMs to 300000 and forwards timeout to exec', async () => {
  const timeouts = [];
  await pickFolder({
    platform: 'win32',
    exec: async (cmd, args, opts) => {
      void cmd; void args;
      timeouts.push(opts.timeout);
      return { stdout: '' };
    },
  });
  await pickFolder({
    platform: 'darwin',
    timeoutMs: 420_000,
    exec: async (cmd, args, opts) => {
      void cmd; void args;
      timeouts.push(opts.timeout);
      return { stdout: '' };
    },
  });
  assert.deepEqual(timeouts, [300_000, 420_000]);
});

test('12. (G5) top-menu setOpen(true) focuses the first visible menu item', () => {
  const prevDoc = globalThis.document;
  const focused = [];
  const attrs = new Map();
  const listeners = new Map();
  const makeListeners = (key) => (ev, fn) => {
    listeners.set(`${key}:${ev}`, fn);
  };

  const hiddenItem = { hidden: true, focus: () => focused.push('hidden') };
  const firstVisible = { hidden: false, focus: () => focused.push('first') };
  const secondVisible = { hidden: false, focus: () => focused.push('second') };

  const btnMore = {
    addEventListener: makeListeners('btnMore'),
    setAttribute: (k, v) => attrs.set(`btnMore:${k}`, v),
    focus: () => focused.push('btnMore'),
  };
  const popMore = {
    hidden: true,
    addEventListener: makeListeners('popMore'),
    querySelectorAll: (sel) => (sel === '[role="menuitem"]' ? [hiddenItem, firstVisible, secondVisible] : []),
  };
  const byId = new Map([['btn-more', btnMore], ['pop-more', popMore]]);
  globalThis.document = {
    activeElement: null,
    getElementById: (id) => byId.get(id) || null,
    addEventListener: makeListeners('doc'),
  };

  try {
    setupTopMenu();
    listeners.get('btnMore:click')({ stopPropagation() {} });
    assert.equal(popMore.hidden, false);
    assert.equal(attrs.get('btnMore:aria-expanded'), 'true');
    assert.deepEqual(focused, ['first']);
  } finally {
    globalThis.document = prevDoc;
  }
});
