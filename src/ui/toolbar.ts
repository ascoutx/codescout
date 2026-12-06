import { t } from '../i18n';
import { el } from './dialogs';
import { icons } from './icons';

export interface ToolbarHandlers {
  menu(): void;
  find(): void;
  goto(): void;
  copySel(): void;
  copyAll(): void;
  settings(): void;
}

export class Toolbar {
  readonly root = el('header', 'titlebar');
  readonly title = el('div', 'title');
  /** Slot for optional editing actions (export…), filled by editing.ts only when enabled. */
  readonly extra = el('span', 'tb-extra');
  private btns: HTMLButtonElement[] = [];
  private copyAllBtn: HTMLButtonElement;
  constructor(h: ToolbarHandlers) {
    const mk = (icon: string, label: string, fn: () => void, cls = '') => {
      const b = el('button', `icon-btn ${cls}`, icon);
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = fn;
      return b;
    };
    const menu = mk(icons.menu, t('files'), h.menu, 'menu-btn');
    const doc = [
      mk(icons.search, t('search'), h.find),
      mk(icons.goto, t('gotoLine'), h.goto),
      mk(icons.copy, t('copySel'), h.copySel),
      mk(icons.copyAll, t('copyAll'), h.copyAll),
    ];
    this.btns = doc;
    this.copyAllBtn = doc[3];
    this.root.append(menu, this.title, this.extra, ...doc, mk(icons.settings, t('settings'), h.settings));
  }
  setCopyAllVisible(on: boolean): void {
    this.copyAllBtn.hidden = !on;
  }
  setDocActionsEnabled(on: boolean): void {
    this.btns.forEach((b) => (b.disabled = !on));
  }
}
