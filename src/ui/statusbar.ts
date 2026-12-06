import { el } from './dialogs';
import { formatSize } from '../files';

export class StatusBar {
  readonly root = el('footer', 'statusbar');
  private pos = el('span', 'sb-item');
  private lang = el('span', 'sb-item');
  private enc = el('span', 'sb-item', 'UTF-8');
  private size = el('span', 'sb-item');
  private wrap = el('button', 'sb-item sb-btn');
  constructor(onToggleWrap: () => void) {
    this.wrap.onclick = onToggleWrap;
    this.root.append(this.pos, this.lang, this.enc, this.size, this.wrap);
    this.update({ line: 0, col: 0, selected: 0 }, null, null, false);
  }
  update(p: { line: number; col: number; selected: number }, lang: string | null, size: number | null, wrap: boolean): void {
    this.pos.textContent = p.line ? `Стр ${p.line}, стлб ${p.col}${p.selected ? ` (${p.selected} выд.)` : ''}` : '';
    this.lang.textContent = lang ?? '';
    this.size.textContent = size == null ? '' : formatSize(size);
    this.enc.style.display = lang == null && size == null ? 'none' : '';
    this.wrap.textContent = wrap ? 'Перенос: вкл' : 'Перенос: выкл';
    this.wrap.setAttribute('aria-pressed', String(wrap));
  }
}
