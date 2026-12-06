/** Shiki highlighter factory (runs inside the worker). Grammars are loaded lazily per language. */
import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import wasmUrl from 'shiki/onig.wasm?url';
import type { ThemeRegistrationRaw } from 'shiki/types';
import { SHIKI_THEMES } from './themes';
import { getLang } from './languages';

let hl: Promise<HighlighterCore> | null = null;
export function getHighlighter(): Promise<HighlighterCore> {
  hl ??= createHighlighterCore({
    themes: SHIKI_THEMES as unknown as ThemeRegistrationRaw[],
    langs: [],
    engine: createOnigurumaEngine(fetch(wasmUrl)),
  });
  return hl;
}

const loaded = new Set<string>();
export async function ensureLang(h: HighlighterCore, id: string): Promise<boolean> {
  if (loaded.has(id)) return true;
  const def = getLang(id);
  if (!def) return false;
  const mod = (await def.load()) as { default: Parameters<HighlighterCore['loadLanguage']>[0] };
  await h.loadLanguage(mod.default);
  loaded.add(id);
  return true;
}
