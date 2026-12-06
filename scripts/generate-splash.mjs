// Generates apple-touch-startup-image PNGs (light + dark, portrait + landscape) and
// injects the <link> tags into index.html between the splash markers. Run: npm run splash
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const dir = `${root}public/splash/`;
mkdirSync(dir, { recursive: true });
const logo = readFileSync(`${root}scripts/assets/logo.svg`);

// [CSS width, CSS height (portrait), device pixel ratio]
const devices = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2], [414, 736, 3],
  [1032, 1376, 2], [1024, 1366, 2], [834, 1210, 2], [834, 1194, 2], [834, 1112, 2], [820, 1180, 2], [810, 1080, 2], [768, 1024, 2], [744, 1133, 2],
];
// Backgrounds = editor background of the Dark 2026 / Light 2026 themes
const themes = { light: '#ffffff', dark: '#121314' };

const tags = [];
for (const [w, h, r] of devices) {
  for (const [scheme, bg] of Object.entries(themes)) {
    for (const orient of ['portrait', 'landscape']) {
      const cw = orient === 'portrait' ? w : h;
      const ch = orient === 'portrait' ? h : w;
      const W = cw * r, H = ch * r;
      const name = `${scheme}-${w}x${h}@${r}-${orient}.png`;
      const size = Math.round(Math.min(W, H) * 0.22);
      const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}"/></svg>`);
      const icon = await sharp(logo, { density: 384 }).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
      await sharp({ create: { width: W, height: H, channels: 3, background: bg } })
        .composite([{ input: icon, left: Math.round((W - size) / 2), top: Math.round((H - size) / 2) }])
        .png({ compressionLevel: 9, palette: false })
        .toFile(dir + name);
      const media = `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: ${orient}) and (prefers-color-scheme: ${scheme})`;
      tags.push(`    <link rel="apple-touch-startup-image" media="${media}" href="/splash/${name}" />`);
    }
  }
}
const idx = `${root}index.html`;
const html = readFileSync(idx, 'utf8');
const next = html.replace(/(<!-- splash:start -->)[\s\S]*?(<!-- splash:end -->)/, `$1\n${tags.join('\n')}\n    $2`);
writeFileSync(idx, next);
console.log(`${tags.length} splash images + link tags written`);
