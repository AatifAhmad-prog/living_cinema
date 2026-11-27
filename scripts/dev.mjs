// Start both apps from the project root; no extra process-manager dependency needed.
import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = [];
let stopping = false;

function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }
}

for (const app of ['server', 'client']) {
  const child = spawn(npm, ['run', 'dev', '--prefix', app], {
    cwd: new URL('../', import.meta.url),
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env
  });
  children.push(child);
  child.on('error', error => {
    console.error(`Unable to launch ${app}:`, error.message);
    stopAll();
    process.exitCode = 1;
  });
  child.on('exit', code => {
    if (!stopping) {
      console.error(`${app} exited (${code ?? 'signal'}). Stopping the other process.`);
      process.exitCode = code || 1;
      stopAll();
    }
  });
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
