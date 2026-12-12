import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../dist');
const indexPath = path.join(dist, 'index.html');
const standalonePath = path.join(dist, 'Apex-Swing.html');
let html = await readFile(indexPath, 'utf8');

const resolveAsset = (url) => {
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return null;
  const clean = decodeURIComponent(url.split(/[?#]/, 1)[0]).replace(/^\.\//, '').replace(/^\//, '');
  return path.join(dist, clean);
};

// Inline local CSS. Use a replacement callback: replacement strings interpret
// $&, $`, and $' specially, and real bundles may contain those sequences.
const links = [...html.matchAll(/<link\b([^>]*?)\bhref=["']([^"']+)["']([^>]*)>/gi)];
for (const match of links) {
  const attrs = `${match[1]} ${match[3]}`;
  const href = match[2];
  const assetPath = resolveAsset(href);
  if (!assetPath) continue;

  if (/stylesheet/i.test(attrs)) {
    const css = await readFile(assetPath, 'utf8');
    const replacement = `<style>\n${css}\n</style>`;
    html = html.replace(match[0], () => replacement);
  } else if (/modulepreload/i.test(attrs) || /preload/i.test(attrs)) {
    html = html.replace(match[0], () => '');
  }
}

// Inline local JavaScript as a module. Escape literal closing-script sequences
// so they remain JavaScript string/template content rather than HTML markup.
const scripts = [...html.matchAll(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi)];
for (const match of scripts) {
  const src = match[2];
  const assetPath = resolveAsset(src);
  if (!assetPath) continue;

  let js = await readFile(assetPath, 'utf8');
  js = js.replace(/<\/script/gi, '<\\/script');
  const attrs = `${match[1]} ${match[3]}`
    .replace(/\bcrossorigin(?:=[^\s>]*)?/gi, '')
    .trim();
  const replacement = `<script ${attrs}>\n${js}\n</script>`;
  // IMPORTANT: callback form prevents JS replacement-token expansion in code.
  html = html.replace(match[0], () => replacement);
}

// Remove remote font service references; the standalone build must work offline.
html = html.replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/gi, () => '');
html = html.replace(/<link[^>]+fonts\.gstatic\.com[^>]*>/gi, () => '');

await writeFile(indexPath, html);
await writeFile(standalonePath, html);
console.log(`Created standalone ${path.relative(process.cwd(), standalonePath)}`);
