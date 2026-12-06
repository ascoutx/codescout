// Renders public/icons/* from scripts/assets/logo.svg (own artwork) with sharp. Run: npm run icons
import sharp from 'sharp';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const out = `${root}public/icons/`;
mkdirSync(out, { recursive: true });
const logo = readFileSync(`${root}scripts/assets/logo.svg`);
// Full-bleed, opaque (no alpha): iOS applies its own rounded mask and paints black behind transparency.
const png = (size, name, svg = logo) => sharp(svg, { density: 384 }).resize(size, size).flatten({ background: '#ffffff' }).removeAlpha().png().toFile(`${out}${name}`);

await Promise.all([
  png(180, 'apple-touch-icon-180.png'),
  png(167, 'apple-touch-icon-167.png'),
  png(152, 'apple-touch-icon-152.png'),
  png(192, 'icon-192.png'),
  png(512, 'icon-512.png'),
  png(512, 'icon-maskable-512.png'), // artwork already sits inside the central ~50% (safe zone is 80%)
  png(32, 'favicon-32.png', readFileSync(`${root}scripts/assets/favicon.svg`)),
]);
copyFileSync(`${root}scripts/assets/favicon.svg`, `${out}favicon.svg`);
console.log('icons written to public/icons');
