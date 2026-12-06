/// <reference lib="webworker" />
/**
 * Tokenizer worker. Holds one document at a time, splits it into CHUNK-line blocks and
 * tokenizes them with Shiki, passing the TextMate grammar state from block to block.
 * Small files: the client asks for the whole range. Large files: only the viewport range
 * (+margin) is requested; states of skipped blocks are computed and cached as checkpoints.
 */
import type { GrammarState } from 'shiki/core';
import { ensureLang, getHighlighter } from './shiki-setup';

export type Tok = [start: number, end: number, color: string, style: number];
export type ToWorker =
  | { t: 'set'; doc: number; lang: string | null; theme: string; text: string }
  | { t: 'range'; doc: number; from: number; to: number };
export type FromWorker =
  | { t: 'tok'; doc: number; from: number; lines: Tok[][] }
  | { t: 'done'; doc: number }
  | { t: 'error'; doc: number; message: string };

const CHUNK = 200;
let doc = -1;
let lines: string[] = [];
let lang: string | null = null;
let theme = '';
let checkpoints = new Map<number, GrammarState | undefined>();
let pending: { doc: number; from: number; to: number } | null = null;
let running = false;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (pending) {
      const req = pending;
      pending = null;
      if (req.doc !== doc || !lang) continue;
      const h = await getHighlighter();
      if (!(await ensureLang(h, lang))) continue;
      const fg = h.getTheme(theme).fg?.toLowerCase();
      const first = Math.floor(req.from / CHUNK);
      const last = Math.floor(Math.max(req.from, req.to - 1) / CHUNK);
      let k = first;
      while (k > 0 && !checkpoints.has(k)) k--;
      for (; k <= last; k++) {
        if (req.doc !== doc || pending) break; // superseded
        const slice = lines.slice(k * CHUNK, (k + 1) * CHUNK);
        if (!slice.length) break;
        const toks = h.codeToTokensBase(slice.join('\n'), {
          lang,
          theme,
          grammarState: checkpoints.get(k),
          tokenizeMaxLineLength: 3000,
          tokenizeTimeLimit: 1500,
        });
        checkpoints.set(k + 1, h.getLastGrammarState(toks));
        if (k >= first) {
          let base = 0; // token offsets are relative to the whole chunk string
          const out: Tok[][] = toks.map((line, li) => {
            const lineStart = base;
            base += (slice[li]?.length ?? 0) + 1;
            const r: Tok[] = [];
            for (const t of line) {
              const color = t.color?.toLowerCase();
              const style = t.fontStyle ?? 0;
              if (!t.content.length || ((!color || color === fg) && !style)) continue;
              r.push([t.offset - lineStart, t.offset - lineStart + t.content.length, color ?? '', style]);
            }
            return r;
          });
          post({ t: 'tok', doc: req.doc, from: k * CHUNK, lines: out });
        }
        await tick();
      }
      if (!pending) post({ t: 'done', doc: req.doc });
    }
  } catch (e) {
    post({ t: 'error', doc, message: String(e) });
  } finally {
    running = false;
    if (pending) void run();
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  if (m.t === 'set') {
    doc = m.doc;
    lang = m.lang;
    theme = m.theme;
    lines = m.text.split(/\r\n|\r|\n/);
    checkpoints = new Map([[0, undefined]]);
    pending = null;
  } else {
    pending = { doc: m.doc, from: m.from, to: m.to };
    void run();
  }
};
