// Install both workspaces once. The root project itself has no npm dependencies.
import { spawnSync } from 'node:child_process';

for (const folder of ['server', 'client']) {
  console.log(`\nInstalling ${folder} dependencies…`);
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--prefix', folder], {
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log('\nReady. Check server/.env, start MongoDB, then run npm run dev.');
