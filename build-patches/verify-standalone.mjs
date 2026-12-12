import { readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const htmlPath = path.resolve('dist/Apex-Swing.html');
const html = await readFile(htmlPath, 'utf8');
const moduleScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];

if (!/<!doctype html>/i.test(html)) throw new Error('Standalone HTML is missing its doctype.');
if (!/<div\s+id=["']root["']\s*>\s*<\/div>/i.test(html)) throw new Error('Standalone HTML is missing the React root element.');
if (moduleScripts.length !== 1) throw new Error(`Expected one inline script, found ${moduleScripts.length}.`);
if (/\bsrc\s*=/.test(moduleScripts[0][1])) throw new Error('Standalone HTML still references an external script.');
if (/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["'](?!data:)/i.test(html)) {
  throw new Error('Standalone HTML still references an external stylesheet.');
}
if (/<script\b[^>]*\bsrc=/i.test(html)) throw new Error('Standalone HTML still contains an external script.');

const js = moduleScripts[0][2];
if (js.length < 100_000) throw new Error(`Inline game bundle unexpectedly small (${js.length} bytes).`);
if (/<\/script/i.test(js)) throw new Error('Inline JavaScript contains an unescaped closing-script sequence.');

const checkPath = path.join(path.dirname(htmlPath), `.standalone-check-${randomUUID()}.mjs`);
try {
  await writeFile(checkPath, js, 'utf8');
  const result = spawnSync(process.execPath, ['--check', checkPath], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`Inline JavaScript syntax check failed:\n${result.stderr || result.stdout}`);
  }
} finally {
  await unlink(checkPath).catch(() => {});
}

console.log(`Standalone HTML verified (${Buffer.byteLength(html)} bytes, ${Buffer.byteLength(js)} bytes of executable JavaScript).`);
