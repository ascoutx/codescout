import type { FromWorker, ToWorker, Tok } from './highlight.worker';

export type TokenHandler = (doc: number, from: number, lines: Tok[][]) => void;

/** Thin wrapper around the tokenizer worker. Falls back silently (no colors) if it fails. */
export class HighlightClient {
  private worker: Worker | null = null;
  private docId = 0;
  onTokens: TokenHandler = () => {};
  onError: (msg: string) => void = () => {};

  private ensure(): Worker | null {
    if (this.worker) return this.worker;
    try {
      const w = new Worker(new URL('./highlight.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data;
        if (m.t === 'tok') this.onTokens(m.doc, m.from, m.lines);
        else if (m.t === 'error') this.onError(m.message);
      };
      w.onerror = () => this.onError('worker failed');
      this.worker = w;
    } catch (e) {
      this.onError(String(e));
    }
    return this.worker;
  }

  get currentDoc(): number {
    return this.docId;
  }

  /** Loads a document into the worker; returns its version id (increments on every call). */
  set(text: string, lang: string | null, theme: string): number {
    this.docId++;
    this.ensure()?.postMessage({ t: 'set', doc: this.docId, lang, theme, text } satisfies ToWorker);
    return this.docId;
  }

  /** Drops results of the current doc version (text changed, new `set` is coming). */
  invalidate(): void {
    this.docId++;
  }

  range(from: number, to: number): void {
    this.worker?.postMessage({ t: 'range', doc: this.docId, from, to } satisfies ToWorker);
  }
}
