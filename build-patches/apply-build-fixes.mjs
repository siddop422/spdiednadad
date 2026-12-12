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

// Add stable hooks and a compact, non-overlapping HUD for phone-sized screens.
const hudPath = path.resolve('src/ui/HudOverlay.tsx');
let hudSource = await readFile(hudPath, 'utf8');
const hudClassPatches = [
  ['className="absolute top-5 left-5 sm:top-6 sm:left-6 flex items-baseline gap-4 px-4 py-2.5 rounded-lg', 'className="hud-telemetry absolute top-5 left-5 sm:top-6 sm:left-6 flex items-baseline gap-4 px-4 py-2.5 rounded-lg'],
  ['className="absolute top-5 left-1/2 -translate-x-1/2 flex items-center gap-4 px-4 py-2 rounded-lg', 'className="hud-challenge-objective absolute top-5 left-1/2 -translate-x-1/2 flex items-center gap-4 px-4 py-2 rounded-lg'],
  ['className={`absolute left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-md', 'className={`hud-toast absolute left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-md'],
  ['className="absolute top-5 right-5 sm:top-6 sm:right-6 flex items-center gap-2 pointer-events-auto', 'className="hud-actions absolute top-5 right-5 sm:top-6 sm:right-6 flex items-center gap-2 pointer-events-auto'],
  ['className="absolute top-18 right-5 sm:top-20 sm:right-6 w-80 rounded-xl', 'className="hud-controls-guide absolute top-18 right-5 sm:top-20 sm:right-6 w-80 rounded-xl'],
  ['className="absolute bottom-4 left-5 sm:bottom-5 sm:left-6 px-2.5 py-1 rounded-md', 'className="hud-bottom-hint absolute bottom-4 left-5 sm:bottom-5 sm:left-6 px-2.5 py-1 rounded-md'],
];
for (const [before, after] of hudClassPatches) {
  if (!hudSource.includes(before) && !hudSource.includes(after)) {
    throw new Error(`Could not apply expected mobile HUD hook: ${before.slice(0, 60)}`);
  }
  hudSource = hudSource.replace(before, after);
}
await writeFile(hudPath, hudSource);

const cssPath = path.resolve('src/index.css');
let cssSource = await readFile(cssPath, 'utf8');
const mobileHudCss = await readFile(path.join(patchDir, 'mobile-hud.css'), 'utf8');
if (!cssSource.includes('/* Apex Swing mobile HUD layout */')) {
  cssSource += `\n\n${mobileHudCss}\n`;
}
await writeFile(cssPath, cssSource);
await unlink(path.resolve('capacitor.config.ts')).catch(() => {});
await copyFile(path.join(patchDir, 'README.md'), path.resolve('README.md'));
await copyFile(path.join(patchDir, 'ANDROID.md'), path.resolve('ANDROID.md'));
await copyFile(path.join(patchDir, 'release-standalone.yml'), path.join(workflowDir, 'release.yml'));

const packagePath = path.resolve('package.json');
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
pkg.scripts.build = 'vite build && node scripts/inline-html.mjs && node scripts/verify-standalone.mjs';
pkg.scripts.test = 'node scripts/run-tests.mjs';
pkg.scripts['android:apk'] = 'npm run build && node scripts/build-android.mjs';
pkg.scripts['desktop:build'] = 'npm run build && electron-builder --win nsis portable --x64 --publish never';
pkg.devDependencies ??= {};
pkg.devDependencies.esbuild = '^0.28.0';
delete pkg.build?.win?.artifactName;
await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);

console.log('Applied the standalone HTML, Android, desktop packaging, and test fixes.');
