// Erzeugt die PNG-Icons aus SVG (einmalig, Ergebnis liegt in public/icons).
// Aufruf: node scripts/make-icons.mjs
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const BG = '#0b0d0e';
const FG = '#c8f04a';

// Hantel-Symbol, zentriert auf 512 × 512, Größe über scale steuerbar.
function glyph(scale) {
  const t = (512 - 512 * scale) / 2;
  return `<g transform="translate(${t} ${t}) scale(${scale})" fill="${FG}">
    <rect x="96" y="176" width="44" height="160" rx="14"/>
    <rect x="148" y="146" width="44" height="220" rx="14"/>
    <rect x="320" y="146" width="44" height="220" rx="14"/>
    <rect x="372" y="176" width="44" height="160" rx="14"/>
    <rect x="192" y="238" width="128" height="36" rx="10"/>
  </g>`;
}

const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${BG}"/>${glyph(1)}</svg>`;
// Vollflächig: iOS rundet selbst ab, Android-"maskable" schneidet bis zu 20 % weg.
const square = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${BG}"/>${glyph(scale)}</svg>`;

const targets = [
  { file: 'icon-192.png', size: 192, svg: rounded, transparent: true },
  { file: 'icon-512.png', size: 512, svg: rounded, transparent: true },
  { file: 'icon-maskable-512.png', size: 512, svg: square(0.78), transparent: false },
  { file: 'apple-touch-icon-180.png', size: 180, svg: square(0.86), transparent: false },
];

await mkdir('public/icons', { recursive: true });
const browser = await chromium.launch();
for (const t of targets) {
  const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  const src = `data:image/svg+xml;base64,${Buffer.from(t.svg).toString('base64')}`;
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><img src="${src}" width="${t.size}" height="${t.size}" style="display:block"></body></html>`,
  );
  await page.waitForFunction(() => document.images[0]?.complete);
  const png = await page.screenshot({ omitBackground: t.transparent, type: 'png' });
  await writeFile(`public/icons/${t.file}`, png);
  await page.close();
  console.log('geschrieben:', t.file);
}
await browser.close();
