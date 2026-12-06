import { t as tr } from '../i18n';
import { el, esc } from './dialogs';
import { icons } from './icons';

export interface TabView {
  id: string;
  name: string;
  path: string;
  dirty: boolean;
}

export class Tabs {
  readonly root = el('div', 'tabs');
  constructor(private h: { onSelect(id: string): void; onClose(id: string): void }) {
    this.root.setAttribute('role', 'tablist');
  }
  render(tabs: TabView[], active: string | null): void {
    this.root.replaceChildren(
      ...tabs.map((t) => {
        const d = el('div', `tab${t.id === active ? ' active' : ''}${t.dirty ? ' dirty' : ''}`);
        d.setAttribute('role', 'tab');
        d.title = t.path;
        const x = el('button', 'tab-close', icons.close);
        x.setAttribute('aria-label', tr('closeTab', { name: t.name }));
        x.onclick = (e) => {
          e.stopPropagation();
          this.h.onClose(t.id);
        };
        d.append(x, el('span', 'tab-name', esc(t.name)), el('span', 'tab-dot'));
        d.onclick = () => this.h.onSelect(t.id);
        return d;
      }),
    );
    this.root.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
