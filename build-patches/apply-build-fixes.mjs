import { copyFile, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const patchDir = path.resolve('build-patches');
const scriptDir = path.resolve('scripts');
const workflowDir = path.resolve('.github/workflows');
await mkdir(scriptDir, { recursive: true });
await mkdir(workflowDir, { recursive: true });

for (const name of [
  'inline-html.mjs',
  'verify-standalone.mjs',
  'run-tests.mjs',
  'smoke-test.mjs',
  'build-android.mjs',
]) {
  await copyFile(path.join(patchDir, name), path.join(scriptDir, name));
}

await copyFile(path.join(patchDir, 'capacitor.config.json'), path.resolve('capacitor.config.json'));
await unlink(path.resolve('capacitor.config.ts')).catch(() => {});
await copyFile(path.join(patchDir, 'README.md'), path.resolve('README.md'));
await copyFile(path.join(patchDir, 'ANDROID.md'), path.resolve('ANDROID.md'));
await copyFile(path.join(patchDir, 'release-standalone.yml'), path.join(workflowDir, 'release.yml'));

const packagePath = path.resolve('package.json');
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
pkg.scripts.build = 'vite build && node scripts/inline-html.mjs && node scripts/verify-standalone.mjs';
pkg.scripts.test = 'node scripts/run-tests.mjs';
pkg.scripts['android:apk'] = 'npm run build && node scripts/build-android.mjs';
pkg.devDependencies ??= {};
pkg.devDependencies.esbuild = '^0.28.0';
delete pkg.build?.win?.artifactName;
await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);

console.log('Applied the standalone HTML, Android, desktop packaging, and test fixes.');
