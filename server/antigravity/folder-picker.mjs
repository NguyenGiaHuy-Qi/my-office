// Native OS folder picker dialog invoked locally via constant OS scripts (no user input interpolated).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

let picking = false;

const WIN_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Windows.Forms',
  '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
  '$d.ShowNewFolderButton = $true',
  '$init = $env:MYOFFICE_PICK_INITIAL',
  'if ($init -and (Test-Path -LiteralPath $init -PathType Container)) { $d.SelectedPath = $init }',
  '$f = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
  'if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }',
  '$f.Dispose()',
].join('; ');

const MAC_SCRIPT = [
  'on run argv',
  '  set p to ""',
  '  if (count of argv) > 0 then set p to item 1 of argv',
  '  if p is not "" then',
  '    try',
  '      return POSIX path of (choose folder default location (POSIX file p))',
  '    end try',
  '  end if',
  '  return POSIX path of (choose folder)',
  'end run',
].join('\n');

const fail = (message, code) => Object.assign(new Error(message), { code });

function defaultExec(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, timeout: 300_000, ...opts }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
        return;
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), code: 0 });
    });
  });
}

function readResult(res) {
  if (typeof res === 'string') return res;
  if (res && typeof res === 'object') return String(res.stdout ?? '');
  return '';
}

function buildResult(chosen) {
  if (!chosen) return { cancelled: true, path: null, isGitRepo: false };
  return { cancelled: false, path: chosen, isGitRepo: fs.existsSync(path.join(chosen, '.git')) };
}

function sanitizeInitial(initial) {
  if (typeof initial !== 'string') return '';
  return initial.replace(/\0/g, '').trim();
}

export async function pickFolder({ initial, platform = process.platform, timeoutMs = 300_000, exec = defaultExec } = {}) {
  if (picking) throw fail('Folder picker is already open.', 'busy');
  picking = true;
  try {
    const init = sanitizeInitial(initial);

    if (platform === 'win32') {
      const env = { ...process.env, MYOFFICE_PICK_INITIAL: init };
      let res;
      try {
        res = await exec('powershell.exe', ['-NoProfile', '-STA', '-NonInteractive', '-Command', WIN_SCRIPT], { env, timeout: timeoutMs });
      } catch (err) {
        if (err?.code === 'ENOENT') throw fail('PowerShell is not available to show the folder picker.', 'unsupported');
        throw err;
      }
      return buildResult(readResult(res).trim());
    }

    if (platform === 'darwin') {
      const safeArg = init && !init.startsWith('-') ? [init] : [];
      let res;
      try {
        res = await exec('osascript', ['-e', MAC_SCRIPT, ...safeArg], { timeout: timeoutMs });
      } catch (err) {
        if (err?.code === 'ENOENT') throw fail('osascript is not available to show the folder picker.', 'unsupported');
        if (Number(err?.code) === 1 || /User canceled|-128/i.test(String(err?.stderr || err?.message || ''))) {
          return buildResult('');
        }
        throw err;
      }
      return buildResult(readResult(res).trim());
    }

    if (platform === 'linux') {
      const zenityArgs = ['--file-selection', '--directory', '--title=Select project folder'];
      if (init) zenityArgs.push(`--filename=${init.endsWith('/') ? init : `${init}/`}`);
      let res;
      try {
        res = await exec('zenity', zenityArgs, { timeout: timeoutMs });
      } catch (err) {
        if (err?.code === 'ENOENT') {
          const kdArgs = init && !init.startsWith('-') ? ['--getexistingdirectory', init] : ['--getexistingdirectory', '.'];
          try {
            res = await exec('kdialog', kdArgs, { timeout: timeoutMs });
          } catch (err2) {
            if (err2?.code === 'ENOENT') throw fail('No folder picker dialog tool found (install zenity or kdialog).', 'unsupported');
            if (Number(err2?.code) === 1) return buildResult('');
            throw err2;
          }
        } else if (Number(err?.code) === 1) {
          return buildResult('');
        } else {
          throw err;
        }
      }
      return buildResult(readResult(res).trim());
    }

    throw fail(`Folder picker is not supported on platform: ${platform}`, 'unsupported');
  } finally {
    picking = false;
  }
}
