import { spawn } from 'node:child_process';
import path from 'node:path';

export function runExec(cmd, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    let executable = cmd;
    let finalArgs = [...args];

    if (cmd === 'npm' && process.platform === 'win32') {
      const nodeDir = path.dirname(process.execPath);
      const npmCli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
      executable = process.execPath;
      finalArgs = [npmCli, ...finalArgs];
    }

    const { input, timeoutMs, ...spawnOptions } = options;
    const child = spawn(executable, finalArgs, {
      shell: false,
      ...spawnOptions
    });

    if (child.stdin) {
      if (input !== undefined) {
        child.stdin.write(input);
      }
      child.stdin.end();
    }

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let timer = null;

    if (timeoutMs) {
      timer = setTimeout(() => {
        timedOut = true;
        if (process.platform === 'win32') {
          const taskkillPath = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'taskkill.exe');
          spawn(taskkillPath, ['/pid', child.pid, '/T', '/F'], { shell: false });
        } else {
          child.kill('SIGKILL');
        }
      }, timeoutMs);
    }

    child.stdout?.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr?.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code !== null ? code : -1, stdout, stderr, ...(timedOut ? { timedOut: true } : {}) });
    });
  });
}

export default runExec;
