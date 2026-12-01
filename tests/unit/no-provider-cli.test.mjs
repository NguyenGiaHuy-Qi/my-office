import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import '../no-provider-cli.mjs';
import { spawn, spawnSync, execFile, execFileSync, exec, execSync, fork } from 'node:child_process';

const skip = process.env.OFFICE_LIVE_CLI === '1' && 'disabled when OFFICE_LIVE_CLI=1';

const expectRefused = (name) => (err) => {
  assert.equal(err?.code, 'ENOENT');
  assert.equal(err?.message, `provider CLI refused in tests: ${name} (set OFFICE_LIVE_CLI=1 to allow)`);
  return true;
};

test('refuses provider CLIs across child_process entry points before spawn', { skip }, async () => {
  assert.throws(() => spawn('/nope/codex'), expectRefused('codex'));
  assert.throws(() => execFileSync('cmd.exe', ['/c', 'C:/nope/claude.cmd', '--version']), expectRefused('claude'));
  assert.throws(() => spawnSync('/nope/agy.exe', ['--version']), expectRefused('agy'));

  const execFileAsync = promisify(execFile);
  await assert.rejects(execFileAsync('/nope/antigravity', ['--version']), expectRefused('antigravity'));

  const execAsync = promisify(exec);
  await assert.rejects(execAsync('"/nope/agy.ps1" --version'), expectRefused('agy'));

  assert.throws(() => execSync('"/nope/codex" --version'), expectRefused('codex'));
  assert.throws(() => execSync('"C:\\nope dir\\claude.bat" --version'), expectRefused('claude'));
  assert.throws(() => fork('/nope/codex.js'), expectRefused('codex'));
  assert.throws(() => execFileSync('node', ['/nope/claude.mjs']), expectRefused('claude'));
  assert.throws(() => execFileSync(process.execPath, ['/nope/claude.mjs']), expectRefused('claude'));
});

test('allows non-provider processes, args beyond first 4 on launchers, and non-launcher args', { skip }, async () => {
  execFileSync(process.execPath, ['-e', '']);
  execFileSync(process.execPath, ['-e', '', 'x', 'y', 'z', 'codex']);

  const execFileAsync = promisify(execFile);
  const { stdout } = await execFileAsync('git', ['--version']);
  assert.match(stdout, /git version/i);

  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', 'codex'], { stdio: 'ignore' });
  } catch (err) {
    assert.notEqual(err.code, 'ENOENT');
    assert.ok(!err.message.includes('provider CLI refused'));
  }
});

test('package.json test script preloads guard and targets tests/ globs only', { skip }, () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const script = pkg.scripts?.test || '';
  assert.ok(script.includes('--import ./tests/no-provider-cli.mjs'));
  assert.ok(!/^node\s+--test\s*$/.test(script));

  const afterTest = script.split(/--test\s+/)[1] || '';
  const targets = afterTest.trim().split(/\s+/).filter(Boolean);
  assert.ok(targets.length > 0);
  for (const target of targets) {
    assert.ok(target.startsWith('tests/'), `unexpected test target: ${target}`);
    assert.ok(target.includes('*'), `expected glob target: ${target}`);
  }
});
