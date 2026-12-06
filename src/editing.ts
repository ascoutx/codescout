/**
 * Editing mode. Loaded ONLY when editing is switched on in Settings (dynamic import from main.ts):
 * autosave to IndexedDB, dirty tracking, export via Web Share / download, and the
 * extra-keys bar above the on-screen keyboard (positioned with visualViewport).
 */
import { redo, undo, cursorCharLeft, cursorCharRight, cursorLineUp, cursorLineDown, insertTab } from '@codemirror/commands';
import type { Editor } from './editor';
import { t } from './i18n';
import { putText } from './storage';
import { el, toast } from './ui/dialogs';
import { icons } from './ui/icons';

export interface EditingCtx {
  editor: Editor;
  toolbarExtra: HTMLElement;
  active(): { id: string; name: string; eol: '\n' | '\r\n' } | null;
  setDirty(id: string, dirty: boolean): void;
  onSaved(id: string, size: number): void;
}

const encoder = new TextEncoder();

export function setupEditing(ctx: EditingCtx): { onChange(): void } {
  const { editor } = ctx;

  // --- export button
  const exp = el('button', 'icon-btn', icons.export);
  exp.title = t('export');
  exp.setAttribute('aria-label', t('export'));
  exp.onclick = () => void exportActive();
  ctx.toolbarExtra.append(exp);

  async function exportActive(): Promise<void> {
    const a = ctx.active();
    if (!a) return;
    const text = editor.fullText().replace(/\n/g, a.eol);
    const file = new File([text], a.name, { type: 'text/plain' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: a.name });
      } else {
        const url = URL.createObjectURL(file);
        const link = Object.assign(document.createElement('a'), { href: url, download: a.name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      ctx.setDirty(a.id, false);
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast(t('exportFail'));
    }
  }

  // --- autosave (debounced)
  let timer = 0;
  const onChange = () => {
    const a = ctx.active();
    if (!a) return;
    ctx.setDirty(a.id, true);
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const text = editor.fullText().replace(/\n/g, a.eol);
      await putText(a.id, text, encoder.encode(text).length);
      ctx.onSaved(a.id, encoder.encode(text).length);
    }, 600);
  };

  // --- extra keys bar
  const bar = el('div', 'keysbar');
  const key = (label: string, run: () => void) => {
    const b = el('button', 'key', label);
    b.onpointerdown = (e) => e.preventDefault(); // keep editor focus / keyboard
    b.onclick = () => {
      run();
      editor.view.focus();
    };
    bar.append(b);
  };
  const ins = (s: string) => () => editor.view.dispatch(editor.view.state.replaceSelection(s));
  const cmd = (c: (v: typeof editor.view) => boolean) => () => c(editor.view);
  key('Tab', cmd(insertTab));
  for (const c of ['(', ')', '[', ']', '{', '}', '<', '>', '"', "'", '`', ';', ':', '/', '\\', '_', '=', '|']) key(c, ins(c));
  key('←', cmd(cursorCharLeft));
  key('→', cmd(cursorCharRight));
  key('↑', cmd(cursorLineUp));
  key('↓', cmd(cursorLineDown));
  key('↶', cmd(undo));
  key('↷', cmd(redo));
  document.body.append(bar);

  const vv = window.visualViewport;
  const place = () => {
    const focused = editor.view.hasFocus;
    const kb = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
    bar.classList.toggle('show', focused && kb > 80);
    bar.style.bottom = `${Math.max(0, kb)}px`;
  };
  vv?.addEventListener('resize', place);
  vv?.addEventListener('scroll', place);
  editor.view.contentDOM.addEventListener('focus', place);
  editor.view.contentDOM.addEventListener('blur', () => bar.classList.remove('show'));

  return { onChange };
}
