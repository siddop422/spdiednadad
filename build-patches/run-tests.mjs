import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

async function collectTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectTests(fullPath));
    else if (entry.isFile() && entry.name.endsWith('.test.ts')) files.push(fullPath);
  }
  return files;
}

const files = (await collectTests(path.resolve('src'))).sort();
if (files.length === 0) throw new Error('No TypeScript test files were found under src/.');
const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files], {
  stdio: 'inherit',
  shell: false,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
