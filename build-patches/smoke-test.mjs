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
  const url = 'http://127.0.0.1:' + server.address().port + '/Apex-Swing.html';
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-webgl',
      '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });

  async function open(options) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__apexGLDiagnostics = { drawCalls: 0, contextLost: false };
      const prototypes = [
        window.WebGLRenderingContext?.prototype,
        window.WebGL2RenderingContext?.prototype,
      ].filter(Boolean);
      for (const prototype of prototypes) {
        for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          const original = prototype[method];
          if (typeof original !== 'function' || original.__apexTracked) continue;
          const wrapped = function (...args) {
            window.__apexGLDiagnostics.drawCalls++;
            return original.apply(this, args);
          };
          wrapped.__apexTracked = true;
          prototype[method] = wrapped;
        }
      }
    });
    page.on('pageerror', error => errors.push('pageerror: ' + error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push('console: ' + message.text());
    });
    page.on('request', request => {
      const u = new URL(request.url());
      if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) {
        errors.push('External request: ' + request.url());
      }
    });
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await page.getByRole('button', { name: 'Enter City' }).waitFor({ state: 'visible', timeout: 15000 });
    const canvas = page.locator('canvas[data-testid="game-canvas"]');
    await canvas.waitFor({ state: 'attached', timeout: 15000 });
    if (!await canvas.evaluate(el => !!(el.getContext('webgl2') || el.getContext('webgl')))) {
      throw new Error('WebGL context failed to initialize.');
    }
    await canvas.evaluate(el => el.addEventListener('webglcontextlost', event => {
      window.__apexGLDiagnostics.contextLost = true;
      event.preventDefault();
    }));
    if ((await page.locator('#root').innerText()).includes('function(e)')) {
      throw new Error('JavaScript source rendered as page text.');
    }
    return { context, page };
  }

  async function diagnose(page, label) {
    return page.evaluate(label => {
      const canvas = document.querySelector('canvas[data-testid="game-canvas"]');
      const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      const rect = canvas?.getBoundingClientRect();
      const style = canvas ? getComputedStyle(canvas) : null;
      const parent = canvas?.parentElement;
      return {
        label,
        state: document.body.dataset.state,
        draws: window.__apexGLDiagnostics?.drawCalls,
        contextLost: gl?.isContextLost(),
        contextLostEvent: window.__apexGLDiagnostics?.contextLost,
        renderer: gl && gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
        rect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
        style: style ? { display: style.display, visibility: style.visibility, opacity: style.opacity, zIndex: style.zIndex } : null,
        parentRect: parent ? (() => {
          const r = parent.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        })() : null,
        centerElement: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.className?.toString?.() || null,
      };
    }, label);
  }

  async function waitForDraws(page, label, minDraws) {
    await page.waitForFunction(min => {
      const canvas = document.querySelector('canvas[data-testid="game-canvas"]');
      const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));
      return !!gl && !gl.isContextLost() &&
        (window.__apexGLDiagnostics?.drawCalls ?? 0) >= min;
    }, minDraws, { timeout: 15000, polling: 100 });
    await page.waitForTimeout(1800);
    console.log('SCENE_STATE ' + JSON.stringify(await diagnose(page, label)));
    await page.screenshot({ path: path.join(evidence, label + '.png'), fullPage: true });
  }

  {
    const { context, page } = await open({ viewport: { width: 1366, height: 768 } });
    await page.screenshot({ path: path.join(evidence, 'desktop-title.png') });
    await page.getByRole('button', { name: 'Challenges & Suits' }).click();
    await page.locator('[data-testid="challenge-hub-modal"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Back (C)' }).click();
    await page.getByRole('button', { name: 'Enter City' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await waitForDraws(page, 'desktop-playing', 100);
    await page.getByRole('button', { name: 'Pause game' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'paused');
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await context.close();
  }

  {
    const { context, page } = await open({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(evidence, 'mobile-title.png'), fullPage: true });
    console.log('SCENE_STATE ' + JSON.stringify(await diagnose(page, 'mobile-title')));
    const titleDraws = (await diagnose(page, 'mobile-title')).draws ?? 0;
    await page.getByRole('button', { name: 'Enter City' }).tap();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await waitForDraws(page, 'mobile-playing', titleDraws + 100);
    const stick = page.getByRole('group', { name: 'Movement joystick' });
    await stick.waitFor({ state: 'visible' });
    const telemetry = await page.locator('.hud-telemetry').boundingBox();
    const actionsBar = await page.locator('.hud-actions').boundingBox();
    if (!telemetry || !actionsBar) throw new Error('Mobile HUD rows missing.');
    if (telemetry.y + telemetry.height > actionsBar.y) throw new Error('Mobile HUD rows overlap.');
    if (actionsBar.x < 0 || actionsBar.x + actionsBar.width > 390) throw new Error('Mobile HUD extends off-screen.');

    await page.evaluate(() => {
      window.__apexKeys = [];
      for (const type of ['keydown', 'keyup']) {
        window.addEventListener(type, event => window.__apexKeys.push(type + ':' + event.code));
      }
    });
    const actions = [
      ['Hold to web swing', 'KeyE'], ['Jump', 'Space'], ['Web zip', 'KeyF'],
      ['Do a trick', 'KeyQ'], ['Dive', 'ShiftLeft'],
    ];
    if (await page.locator('.mobile-action').count() !== 5) throw new Error('Expected five mobile action buttons.');
    for (const [label, code] of actions) {
      await page.getByRole('button', { name: label }).tap();
      const sent = await page.evaluate(key => ({
        down: window.__apexKeys.includes('keydown:' + key),
        up: window.__apexKeys.includes('keyup:' + key),
      }), code);
      if (!sent.down || !sent.up) throw new Error(label + ' did not emit press/release.');
    }
    const bounds = await stick.boundingBox();
    if (!bounds) throw new Error('Joystick is not visible.');
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + Math.min(38, bounds.width * 0.35), y, { steps: 4 });
    await page.mouse.up();
    const movement = await page.evaluate(() => ({
      down: window.__apexKeys.includes('keydown:KeyD'),
      up: window.__apexKeys.includes('keyup:KeyD'),
    }));
    if (!movement.down || !movement.up) throw new Error('Joystick movement press/release failed.');
    await context.close();
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('PASS: desktop and mobile scenes, desktop menus/pause, mobile HUD, joystick and five touch actions.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}