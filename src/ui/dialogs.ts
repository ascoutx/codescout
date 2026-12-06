import { t } from '../i18n';
import { icons } from './icons';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

let toastEl: HTMLElement | null = null;
let toastTimer = 0;
export function toast(msg: string, ms = 2200): void {
  toastEl ??= document.body.appendChild(el('div', 'toast'));
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl?.classList.remove('show'), ms);
}

let hudEl: HTMLElement | null = null;
let hudTimer = 0;
/** Small dark centred label ("125%", "Top", "Bottom"), like iOS HUDs. */
export function showHud(text: string, where: 'center' | 'top' | 'bottom' = 'center', ms = 700): void {
  hudEl ??= document.body.appendChild(el('div', 'hud'));
  hudEl.textContent = text;
  hudEl.dataset.where = where;
  hudEl.classList.add('show');
  clearTimeout(hudTimer);
  hudTimer = window.setTimeout(() => hudEl?.classList.remove('show'), ms);
}

export interface Sheet {
  body: HTMLElement;
  close(): void;
}
const stack: Sheet[] = [];
/** Modal sheet (bottom sheet on phones, centered card on tablets). */
export function openSheet(title: string, opts: { onClose?: () => void } = {}): Sheet {
  const scrim = el('div', 'sheet-scrim');
  const card = el('div', 'sheet');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', title);
  const head = el('div', 'sheet-head', `<span>${esc(title)}</span>`);
  const x = el('button', 'icon-btn', icons.close);
  x.setAttribute('aria-label', t('close'));
  head.append(x);
  const body = el('div', 'sheet-body');
  card.append(head, body);
  scrim.append(card);
  document.body.append(scrim);
  requestAnimationFrame(() => scrim.classList.add('show'));
  const sheet: Sheet = {
    body,
    close() {
      const i = stack.indexOf(sheet);
      if (i < 0) return;
      stack.splice(i, 1);
      scrim.classList.remove('show');
      setTimeout(() => scrim.remove(), 200);
      opts.onClose?.();
    },
  };
  stack.push(sheet);
  x.onclick = () => sheet.close();
  scrim.addEventListener('pointerdown', (e) => e.target === scrim && sheet.close());
  return sheet;
}
export function closeTopSheet(): boolean {
  const top = stack[stack.length - 1];
  top?.close();
  return !!top;
}

export function promptLine(title: string, label: string, onSubmit: (v: string) => void, initial = ''): void {
  const s = openSheet(title);
  const input = el('input', 'text-input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.placeholder = label;
  input.value = initial;
  input.enterKeyHint = 'go';
  const go = el('button', 'btn primary', t('go'));
  s.body.append(input, go);
  const submit = () => {
    s.close();
    onSubmit(input.value.trim());
  };
  go.onclick = submit;
  input.onkeydown = (e) => e.key === 'Enter' && submit();
  setTimeout(() => input.focus(), 120);
}
