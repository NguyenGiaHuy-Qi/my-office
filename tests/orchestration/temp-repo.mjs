import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const origCwd = process.cwd();
const dirs = [];
let hookRegistered = false;

function cleanupDirs() {
  try { process.chdir(origCwd); } catch {}
  for (let i = dirs.length - 1; i >= 0; i--) {
    try {
      fs.rmSync(dirs[i], { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {}
  }
}

export function tempDir(prefix = 'mo-test-') {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  dirs.push(dir);
  if (!hookRegistered) {
    hookRegistered = true;
    process.on('exit', cleanupDirs);
  }
  return dir;
}

export function tempRepo() {
  const cwd = tempDir('mo-repo-');
  const git = (...args) => execFileSync('git', args, { cwd, windowsHide: true, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(cwd, 'tracked.txt'), 'base\n', 'utf8');
  fs.writeFileSync(path.join(cwd, '.gitignore'), '/.orchestration-worktrees/\n/.test-worktrees/\n/scratch/\n', 'utf8');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return cwd;
}
