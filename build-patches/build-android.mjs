import { access, chmod } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve('.');
const androidDir = path.join(root, 'android');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

try {
  await access(androidDir);
} catch {
  console.log('Creating the Android project for the first build...');
  run(npx, ['cap', 'add', 'android']);
}

run(npx, ['cap', 'sync', 'android']);

const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const wrapperPath = path.join(androidDir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
if (process.platform !== 'win32') await chmod(wrapperPath, 0o755);
run(wrapper, ['assembleDebug', '--no-daemon'], androidDir);

console.log(`APK created at ${path.join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk')}`);
