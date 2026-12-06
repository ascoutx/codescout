import { Compartment, EditorSelection, EditorState, StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, gutters, highlightSpecialChars, keymap, lineNumbers, type DecorationSet, type ViewUpdate, ViewPlugin } from '@codemirror/view';
import { codeFolding, foldGutter, foldKeymap, foldService } from '@codemirror/language';
import { closeSearchPanel, openSearchPanel, searchPanelOpen, search, searchKeymap, findNext, findPrevious } from '@codemirror/search';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { FONT_BASE, FONT_MAX, FONT_MIN, LARGE_FILE_BYTES } from './config';
import { showHud } from './ui/dialogs';
import { editingOn } from './settings';
import { HighlightClient } from './highlight-client';
import type { Tok } from './highlight.worker';

const CHUNK = 200;
const RU: Record<string, string> = {
  Find: 'Найти', Replace: 'Заменить', next: '↓', previous: '↑', all: 'все', 'match case': 'Aa', regexp: 'regex', 'by word': 'слово',
  replace: 'заменить', 'replace all': 'заменить все', close: '×', 'Go to line': 'Перейти к строке', go: 'ок',
};

/* ---------- token → decoration field ---------- */
const addTokens = StateEffect.define<{ from: number; lines: Tok[][] }>();
const clearTokens = StateEffect.define<null>();

const markCache = new Map<string, Decoration>();
function mark(color: string, style: number): Decoration {
  const key = `${color}|${style}`;
  let d = markCache.get(key);
  if (!d) {
    let css = color ? `color:${color};` : '';
    if (style & 1) css += 'font-style:italic;';
    if (style & 2) css += 'font-weight:bold;';
    const deco: string[] = [];
    if (style & 4) deco.push('underline');
    if (style & 8) deco.push('line-through');
    if (deco.length) css += `text-decoration:${deco.join(' ')};`;
    d = Decoration.mark({ attributes: { style: css } });
    markCache.set(key, d);
  }
  return d;
}

const tokenField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(clearTokens)) value = Decoration.none;
      else if (e.is(addTokens)) {
        const doc = tr.state.doc;
        const { from, lines } = e.value;
        if (from >= doc.lines) continue;
        const last = Math.min(from + lines.length, doc.lines);
        const start = doc.line(from + 1).from;
        const end = doc.line(last).to;
        const add: Range<Decoration>[] = [];
        for (let i = 0; i < last - from; i++) {
          const line = doc.line(from + i + 1);
          for (const [s, t, color, style] of lines[i]) {
            const a = line.from + s;
            const b = Math.min(line.from + t, line.to);
            if (a < b) add.push(mark(color, style).range(a, b));
          }
        }
        value = value.update({ filter: (f, t) => t <= start || f >= end, add, sort: true });
      }
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/* ---------- indentation-based folding (no Lezer grammars are used) ---------- */
const indentOf = (s: string) => {
  let n = 0;
  for (const ch of s) {
    if (ch === ' ') n++;
    else if (ch === '\t') n += 4;
    else break;
  }
  return n;
};
const indentFold = foldService.of((state, lineStart) => {
  const doc = state.doc;
  const line = doc.lineAt(lineStart);
  if (!line.text.trim()) return null;
  const base = indentOf(line.text);
  let endPos = -1;
  const max = Math.min(doc.lines, line.number + 4000);
  for (let n = line.number + 1; n <= max; n++) {
    const l = doc.line(n);
    if (!l.text.trim()) continue;
    if (indentOf(l.text) > base) endPos = l.to;
    else {
      // let a closing bracket / end line at the same level stay visible
      break;
    }
  }
  return endPos > line.to ? { from: line.to, to: endPos } : null;
});

/* ---------- Editor ---------- */
export interface EditorEvents {
  onSelection(state: EditorState): void;
  onChange(state: EditorState): void;
  onZoom(size: number): void;
  onHighlightError(msg: string): void;
}

export class Editor {
  readonly view: EditorView;
  readonly hl = new HighlightClient();
  private wrapComp = new Compartment();
  private gutterComp = new Compartment();
  private lineNums = true;
  private fixedGutters = true;
  private foldMarks = true;
  private foldPinned = true;
  private editComp = new Compartment();
  private wrap = false;
  private large = false;
  private hlDoc = -1;
  private done = new Set<number>();
  private rangeTimer = 0;
  private editTimer = 0;
  private lang: string | null = null;
  private theme = '';
  fontSize = FONT_BASE;

  constructor(parent: HTMLElement, private ev: EditorEvents) {
    this.view = new EditorView({ parent, state: this.createState('') });
    this.hl.onTokens = (doc, from, lines) => {
      if (doc !== this.hlDoc || doc !== this.hl.currentDoc) return;
      this.done.add(Math.floor(from / CHUNK));
      this.view.dispatch({ effects: addTokens.of({ from, lines }) });
    };
    this.hl.onError = (m) => ev.onHighlightError(m);
    this.view.scrollDOM.addEventListener('scroll', () => this.view.dom.style.setProperty('--scrollx', `${this.view.scrollDOM.scrollLeft}px`), { passive: true });
    this.initPinchZoom();
    this.initTapCaret();
  }

  private extensions(): Extension[] {
    const self = this;
    const ext: Extension[] = [
      this.gutterComp.of(this.gutterExt()),
      codeFolding({ placeholderText: '⋯' }),
      indentFold,
      highlightSpecialChars(),
      search({ top: true }),
      EditorState.phrases.of(RU),
      tokenField,
      this.wrapComp.of(this.wrap ? EditorView.lineWrapping : []),
      this.editComp.of([EditorView.editable.of(editingOn()), EditorState.readOnly.of(!editingOn())]),
      keymap.of([...searchKeymap, ...foldKeymap]),
      EditorView.contentAttributes.of(
        editingOn()
          ? { spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off', autocomplete: 'off' }
          : { 'aria-readonly': 'true' },
      ),
      EditorView.updateListener.of((u: ViewUpdate) => {
        if (u.selectionSet || u.docChanged) this.ev.onSelection(u.state);
        if (u.docChanged) {
          this.ev.onChange(u.state);
          if (editingOn()) self.rehighlightSoon();
        }
      }),
      ViewPlugin.fromClass(
        class {
          update(u: ViewUpdate) {
            if (u.viewportChanged && self.large) self.requestViewport();
          }
        },
      ),
    ];
    if (editingOn()) ext.push(history(), keymap.of([...defaultKeymap, ...historyKeymap]));
    return ext;
  }

  /** Line numbers on/off; `fixed` = gutter stays pinned while scrolling horizontally. */
  private gutterExt(): Extension {
    // CodeMirror pins all gutters together; an unpinned fold column next to pinned line numbers
    // is emulated in CSS (.fold-float) by sliding it out with the horizontal scroll offset.
    const fixed = this.lineNums ? this.fixedGutters : this.foldPinned;
    return [
      gutters({ fixed }),
      this.foldMarks ? foldGutter({ openText: '⌄', closedText: '›' }) : [],
      this.lineNums ? lineNumbers() : [],
    ];
  }
  setGutters(lineNums: boolean, fixed: boolean, fold: boolean, foldPinned: boolean): void {
    this.foldPinned = foldPinned;
    this.lineNums = lineNums;
    this.fixedGutters = fixed;
    this.foldMarks = fold;
    this.view.dom.classList.toggle('fold-float', fold && lineNums && fixed && !foldPinned);
    this.view.dispatch({ effects: this.gutterComp.reconfigure(this.gutterExt()) });
  }

  createState(text: string, selection?: { anchor: number; head: number }): EditorState {
    const len = text.length;
    const sel = selection && selection.anchor <= len && selection.head <= len ? EditorSelection.single(selection.anchor, selection.head) : undefined;
    return EditorState.create({ doc: text, selection: sel, extensions: this.extensions() });
  }

  /** Shows a tab's state and starts (re)highlighting for it. */
  show(state: EditorState, lang: string | null, theme: string, hasColors: boolean): void {
    this.view.setState(state);
    this.view.dispatch({
      effects: [
        this.wrapComp.reconfigure(this.wrap ? EditorView.lineWrapping : []),
        this.gutterComp.reconfigure(this.gutterExt()),
        ...(hasColors ? [] : [clearTokens.of(null)]),
      ],
    });
    this.attachHighlight(lang, theme, hasColors);
  }

  private attachHighlight(lang: string | null, theme: string, hasColors: boolean): void {
    this.lang = lang;
    this.theme = theme;
    this.large = this.view.state.doc.length > LARGE_FILE_BYTES;
    this.done.clear();
    this.hlDoc = this.hl.set(this.view.state.doc.toString(), lang, theme);
    if (!lang) return;
    if (hasColors && !this.large) return; // decorations survived in the state
    if (this.large) this.requestViewport();
    else this.hl.range(0, this.view.state.doc.lines);
  }

  /** Re-tokenize the current doc (theme change). */
  rehighlight(theme: string): void {
    this.view.dispatch({ effects: clearTokens.of(null) });
    this.attachHighlight(this.lang, theme, false);
  }

  private rehighlightSoon(): void {
    this.hl.invalidate();
    clearTimeout(this.editTimer);
    this.editTimer = window.setTimeout(() => this.attachHighlight(this.lang, this.theme, false), 450);
  }

  private requestViewport(): void {
    clearTimeout(this.rangeTimer);
    this.rangeTimer = window.setTimeout(() => {
      const v = this.view;
      const doc = v.state.doc;
      const l1 = doc.lineAt(v.viewport.from).number - 1 - 150;
      const l2 = doc.lineAt(v.viewport.to).number + 150;
      const c1 = Math.max(0, Math.floor(l1 / CHUNK));
      const c2 = Math.floor(Math.min(doc.lines, l2) / CHUNK);
      let lo = -1;
      let hi = -1;
      for (let c = c1; c <= c2; c++) if (!this.done.has(c)) (lo < 0 && (lo = c), (hi = c));
      if (lo >= 0) this.hl.range(lo * CHUNK, (hi + 1) * CHUNK);
    }, 100);
  }

  /* ----- settings ----- */
  setWrap(on: boolean): void {
    this.wrap = on;
    this.view.dispatch({ effects: this.wrapComp.reconfigure(on ? EditorView.lineWrapping : []) });
  }
  setFont(size: number, family: string): void {
    this.fontSize = size;
    const r = document.documentElement.style;
    r.setProperty('--font-size', `${size}px`);
    r.setProperty('--font-mono', family);
    this.view.requestMeasure();
  }

  /* ----- navigation / search ----- */
  openSearch(): void {
    openSearchPanel(this.view);
  }
  toggleSearch(): void {
    if (searchPanelOpen(this.view.state)) closeSearchPanel(this.view);
    else openSearchPanel(this.view);
  }
  closeSearch(): void {
    closeSearchPanel(this.view);
  }
  next(): void {
    findNext(this.view);
  }
  prev(): void {
    findPrevious(this.view);
  }
  gotoLine(line: number, col = 1): void {
    const doc = this.view.state.doc;
    const l = doc.line(Math.min(Math.max(1, line), doc.lines));
    const pos = Math.min(l.from + Math.max(0, col - 1), l.to);
    this.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
  }

  /* ----- copy ----- */
  selectedText(): string {
    const ws = window.getSelection();
    if (ws && !ws.isCollapsed && this.view.dom.contains(ws.anchorNode)) return ws.toString();
    const s = this.view.state.selection.main;
    return s.empty ? '' : this.view.state.sliceDoc(s.from, s.to);
  }
  fullText(): string {
    return this.view.state.doc.toString();
  }

  /* ----- touch behaviours ----- */
  private initPinchZoom(): void {
    const el = this.view.scrollDOM;
    let startDist = 0;
    let startSize = 0;
    let ratio = 1;
    let cx = 0; // pinch centre, relative to the scroller
    let cy = 0;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2) {
          startDist = dist(e.touches);
          startSize = this.fontSize;
          ratio = 1;
          const r = el.getBoundingClientRect();
          cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
          cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
          el.style.transformOrigin = `${cx}px ${cy}px`;
          el.style.willChange = 'transform';
        }
      },
      { passive: true },
    );
    // While pinching only a GPU transform is animated (smooth); the real font size is committed on release.
    el.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length !== 2 || !startDist) return;
        e.preventDefault();
        const size = Math.min(FONT_MAX, Math.max(FONT_MIN, (startSize * dist(e.touches)) / startDist));
        ratio = size / startSize;
        el.style.transform = `scale(${ratio})`;
        showHud(`${Math.round(((startSize * ratio) / FONT_BASE) * 100)}%`, 'center', 800);
      },
      { passive: false },
    );
    const end = () => {
      if (!startDist) return;
      startDist = 0;
      el.style.transform = '';
      el.style.willChange = '';
      const size = Math.round(startSize * ratio * 10) / 10;
      if (size === this.fontSize) return;
      const k = size / this.fontSize;
      const x = (el.scrollLeft + cx) * k - cx;
      const y = (el.scrollTop + cy) * k - cy;
      this.setFont(size, document.documentElement.style.getPropertyValue('--font-mono'));
      this.ev.onZoom(size);
      this.view.requestMeasure();
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, x);
        el.scrollTop = Math.max(0, y);
      });
    };
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    // Safari's own page-pinch gesture
    for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => e.preventDefault());
  }

  /** Eased scroll to the top/bottom; for long distances it first jumps close, so virtualised rendering stays smooth. */
  scrollEdge(edge: 'top' | 'bottom'): void {
    const el = this.view.scrollDOM;
    const max = () => Math.max(0, el.scrollHeight - el.clientHeight);
    const span = el.clientHeight * 2.5;
    const from = edge === 'top' ? Math.min(el.scrollTop, span) : Math.max(el.scrollTop, max() - span);
    el.scrollTop = from;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 260);
      const k = 1 - (1 - p) ** 3; // ease-out
      const to = edge === 'top' ? 0 : max();
      el.scrollTop = from + (to - from) * k;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** In read-only mode the editor is not focusable, so move CM's (invisible) caret on tap for the status bar. */
  private initTapCaret(): void {
    this.view.contentDOM.addEventListener('click', (e) => {
      if (editingOn()) return;
      const ws = window.getSelection();
      if (ws && !ws.isCollapsed) return;
      const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos != null) this.view.dispatch({ selection: { anchor: pos } });
    });
  }
}
