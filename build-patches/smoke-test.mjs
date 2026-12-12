import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import path from 'node:path';

const html = await readFile(path.resolve('dist/Apex-Swing.html'));
const evidence = path.resolve('release/smoke');
await mkdir(evidence, { recursive: true });
const server = createServer((req, res) => {
  if (req.url === '/' || req.url === '/Apex-Swing.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(html);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

let browser;
const errors = [];
try {
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port + '/Apex-Swing.html';
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-webgl',
      '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });

  async function open(options) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const requested = new URL(request.url());
      if (!['127.0.0.1', 'localhost'].includes(requested.hostname) &&
          !['data:', 'blob:'].includes(requested.protocol)) {
        errors.push('Unexpected external request: ' + request.url());
      }
    });
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await page.getByRole('button', { name: 'Enter City' }).waitFor({ state: 'visible', timeout: 15000 });
    const canvas = page.locator('canvas[data-testid="game-canvas"]');
    await canvas.waitFor({ state: 'attached', timeout: 15000 });
    const hasWebGL = await canvas.evaluate(element =>
      Boolean(element.getContext('webgl2') || element.getContext('webgl')));
    if (!hasWebGL) throw new Error('WebGL canvas did not initialize.');
    const visibleText = await page.locator('#root').innerText();
    if (visibleText.includes('function(e)')) throw new Error('JavaScript source is rendered as page text.');
    return { context, page };
  }

  {
    const { context, page } = await open({ viewport: { width: 1366, height: 768 } });
    await page.screenshot({ path: path.join(evidence, 'desktop-title.png') });
    await page.getByRole('button', { name: 'Challenges & Suits' }).click();
    await page.locator('[data-testid="challenge-hub-modal"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Back (C)' }).click();
    await page.getByRole('button', { name: 'Enter City' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await page.screenshot({ path: path.join(evidence, 'desktop-playing.png') });
    await page.getByRole('button', { name: 'Pause game' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'paused');
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await context.close();
  }

  {
    const { context, page } = await open({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    await page.getByRole('button', { name: 'Enter City' }).tap();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    const stick = page.getByRole('group', { name: 'Movement joystick' });
    await stick.waitFor({ state: 'visible' });
    await page.evaluate(() => {
      window.__apexKeys = [];
      ['keydown', 'keyup'].forEach(type => window.addEventListener(type, event => {
        window.__apexKeys.push(type + ':' + event.code);
      }));
    });
    await page.screenshot({ path: path.join(evidence, 'mobile-playing.png') });
    const actions = [
      ['Hold to web swing', 'KeyE'], ['Jump', 'Space'], ['Web zip', 'KeyF'],
      ['Do a trick', 'KeyQ'], ['Dive', 'ShiftLeft'],
    ];
    if (await page.locator('.mobile-action').count() !== 5) {
      throw new Error('Expected five mobile action buttons.');
    }
    for (const action of actions) {
      await page.getByRole('button', { name: action[0] }).tap();
      const sent = await page.evaluate(code => ({
        down: window.__apexKeys.includes('keydown:' + code),
        up: window.__apexKeys.includes('keyup:' + code),
      }), action[1]);
      if (!sent.down || !sent.up) throw new Error(action[0] + ' did not send both key events.');
    }
    const bounds = await stick.boundingBox();
    if (!bounds) throw new Error('Joystick is not visible.');
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + Math.min(38, bounds.width * 0.35), y, { steps: 4 });
    await page.mouse.up();
    const moved = await page.evaluate(() => ({
      down: window.__apexKeys.includes('keydown:KeyD'),
      up: window.__apexKeys.includes('keyup:KeyD'),
    }));
    if (!moved.down || !moved.up) throw new Error('Joystick did not send right movement press/release.');
    await context.close();
  }

  if (errors.length) throw new Error(errors.join('; '));
  console.log('PASS: HTML renders, WebGL initializes, desktop menus and pause/resume work, and all mobile controls send input.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}