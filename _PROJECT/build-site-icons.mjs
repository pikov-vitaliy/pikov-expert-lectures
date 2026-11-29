// Растровые значки главной pikov.expert из favicon.svg (личный знак «Щит и крылья»).
// Пишет favicon.ico (PNG-кадры 16, 32 и 48 px, прозрачные углы) и
// apple-touch-icon.png (180×180, непрозрачный: плитка в край, углы скругляет iOS).
// Каждый размер рендерится из SVG отдельно, геометрия знака не упрощается.
// Нужен Playwright из _PROJECT/.browser-node (npm ci --prefix _PROJECT/.browser-node).
// Запуск после правки favicon.svg: node _PROJECT/build-site-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const projectDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(projectDir);
const playwrightPath = path.join(projectDir, '.browser-node', 'node_modules', 'playwright');
if (!fs.existsSync(playwrightPath)) throw new Error('Playwright is not installed in _PROJECT/.browser-node');
const { chromium } = require(playwrightPath);

const svg = fs.readFileSync(path.join(root, 'favicon.svg'), 'utf8');
if (!/viewBox="0 0 24 24"/.test(svg)) throw new Error('favicon.svg must keep viewBox="0 0 24 24"');
// Цвет плитки светлой темы: им же залит край apple-touch-icon.
const tile = svg.match(/\.tile\{fill:(#[0-9A-Fa-f]{6})\}/)?.[1];
if (!tile) throw new Error('favicon.svg: light tile colour (.tile{fill:#RRGGBB}) not found');
// Плитка чистовика занимает квадрат 1..23; для apple-touch-icon он и есть весь кадр.
const fullBleed = svg.replace('viewBox="0 0 24 24"', 'viewBox="1 1 22 22"');

const dataUri = source => `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`;

async function render(page, source, size, background) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:${background}"><img alt="" src="${dataUri(source)}" width="${size}" height="${size}" style="display:block"></body></html>`);
  await page.locator('img').evaluate(image => image.decode());
  return page.screenshot({ type: 'png', omitBackground: background === 'transparent', clip: { x: 0, y: 0, width: size, height: size } });
}

function ico(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length + 16 * frames.length;
  const entries = frames.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...frames.map(frame => frame.png)]);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1, colorScheme: 'light' });
  const frames = [];
  for (const size of [16, 32, 48]) frames.push({ size, png: await render(page, svg, size, 'transparent') });
  fs.writeFileSync(path.join(root, 'favicon.ico'), ico(frames));
  fs.writeFileSync(path.join(root, 'apple-touch-icon.png'), await render(page, fullBleed, 180, tile));
} finally {
  await browser.close();
}
console.log(`SITE ICONS OK: favicon.ico (16, 32, 48), apple-touch-icon.png (180, ${tile})`);
