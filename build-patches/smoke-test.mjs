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
    await canvas.evaluate(el => {
      window.__apexGLContextLost = false;
      el.addEventListener('webglcontextlost', event => {
        window.__apexGLContextLost = true;
        event.preventDefault();
      });
    });
    if ((await page.locator('#root').innerText()).includes('function(e)')) {
      throw new Error('JavaScript source rendered as page text.');
    }
    return { context, page };
  }

  async function inspectScene(page, label) {
    return await page.evaluate(label => {
      const canvas = document.querySelector('canvas[data-testid="game-canvas"]');
      if (!canvas) return { label, canvas: false };
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return { label, canvas: true, gl: false };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const rect = canvas.getBoundingClientRect();
      const diagnostic = {
        label,
        width: canvas.width,
        height: canvas.height,
        cssWidth: rect.width,
        cssHeight: rect.height,
        contextLost: gl.isContextLost(),
        contextLostEvent: window.__apexGLContextLost,
        renderer: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        vendor: gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
        bodyState: document.body.dataset.state,
      };
      if (!diagnostic.contextLost && canvas.width && canvas.height) {
        try {
          gl.finish();
          diagnostic.glError = gl.getError();
          const pixels = new Uint8Array(canvas.width * canvas.height * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          let nonBlack = 0;
          let opaque = 0;
          for (let i = 0; i < pixels.length; i += 32) {
            if (pixels[i] > 24 || pixels[i + 1] > 24 || pixels[i + 2] > 28) nonBlack++;
            if (pixels[i + 3] > 0) opaque++;
          }
          diagnostic.nonBlackSamples = nonBlack;
          diagnostic.opaqueSamples = opaque;
        } catch (error) {
          diagnostic.readPixelsError = String(error);
        }
      }
      return diagnostic;
    }, label);
  }

  async function waitForScene(page, label) {
    try {
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas[data-testid="game-canvas"]');
        if (!canvas || !canvas.width || !canvas.height) return false;
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl || gl.isContextLost()) return false;
        gl.finish();
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let visible = 0;
        for (let i = 0; i < pixels.length; i += 32) {
          if (pixels[i] > 24 || pixels[i + 1] > 24 || pixels[i + 2] > 28) visible++;
        }
        return visible > 180;
      }, null, { timeout: 20000, polling: 500 });
    } catch (error) {
      const diagnostic = await inspectScene(page, label);
      console.error('WEBGL_DIAGNOSTIC ' + JSON.stringify(diagnostic));
      await page.screenshot({ path: path.join(evidence, label + '-render-failed.png'), fullPage: true });
      await page.screenshot({ path: path.join(evidence, label + '-canvas-failed.png') });
      throw new Error('No rendered 3D scene: ' + JSON.stringify(diagnostic) + '; ' + error.message);
    }
  }

  {
    const { context, page } = await open({ viewport: { width: 1366, height: 768 } });
    await page.screenshot({ path: path.join(evidence, 'desktop-title.png') });
    await page.getByRole('button', { name: 'Challenges & Suits' }).click();
    await page.locator('[data-testid="challenge-hub-modal"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Back (C)' }).click();
    await page.getByRole('button', { name: 'Enter City' }).click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await waitForScene(page, 'desktop');
    await page.screenshot({ path: path.join(evidence, 'desktop-playing.png') });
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
    await page.getByRole('button', { name: 'Enter City' }).tap();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await waitForScene(page, 'mobile');
    const stick = page.getByRole('group', { name: 'Movement joystick' });
    await stick.waitFor({ state: 'visible' });
    await page.evaluate(() => {
      window.__apexKeys = [];
      for (const type of ['keydown', 'keyup']) {
        window.addEventListener(type, event => window.__apexKeys.push(type + ':' + event.code));
      }
    });
    const telemetry = await page.locator('.hud-telemetry').boundingBox();
    const actionsBar = await page.locator('.hud-actions').boundingBox();
    if (!telemetry || !actionsBar) throw new Error('Mobile HUD rows missing.');
    if (telemetry.y + telemetry.height > actionsBar.y) throw new Error('Mobile HUD rows overlap.');
    if (actionsBar.x < 0 || actionsBar.x + actionsBar.width > 390) throw new Error('Mobile HUD extends off-screen.');
    await page.screenshot({ path: path.join(evidence, 'mobile-playing.png') });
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
  console.log('PASS: offline HTML, visible 3D scene, WebGL, desktop menus/pause, mobile HUD, joystick and five touch actions.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}