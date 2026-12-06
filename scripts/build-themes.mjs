// Resolves "include" chains of VS Code built-in themes into single JSON files.
// Read-only on the VS Code install. Usage: node scripts/build-themes.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const APP = process.env.VSCODE_APP ?? '/Applications/Visual Studio Code.app/Contents/Resources/app';
const DIR = `${APP}/extensions/theme-defaults/themes`;

function parseJsonc(t) {
  let out = '', inStr = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) { out += c; if (c === '\\') out += t[++i]; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; continue; }
    if (c === '/' && t[i + 1] === '*') { i += 2; while (!(t[i] === '*' && t[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}
function load(path) {
  const t = parseJsonc(readFileSync(path, 'utf8'));
  let colors = {}, tokenColors = [], semantic = {};
  if (t.include) {
    const p = load(resolve(dirname(path), t.include));
    colors = p.colors; tokenColors = p.tokenColors; semantic = p.semanticTokenColors;
  }
  if (typeof t.tokenColors === 'string') t.tokenColors = load(resolve(dirname(path), t.tokenColors)).tokenColors;
  return {
    name: t.name ?? 'theme', type: t.type,
    colors: { ...colors, ...(t.colors ?? {}) },
    tokenColors: [...tokenColors, ...(t.tokenColors ?? [])],
    semanticTokenColors: { ...semantic, ...(t.semanticTokenColors ?? {}) },
  };
}
for (const [file, out, name] of [['2026-dark.json', 'dark-2026.json', 'Dark 2026'], ['2026-light.json', 'light-2026.json', 'Light 2026']]) {
  const t = load(`${DIR}/${file}`);
  const res = { name, displayName: name, ...t, name };
  writeFileSync(new URL(`../src/themes/${out}`, import.meta.url), JSON.stringify(res, null, 1));
  console.log(out, Object.keys(t.colors).length, 'colors', t.tokenColors.length, 'tokenColors');
}
