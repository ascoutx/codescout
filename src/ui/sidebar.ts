import { el, esc } from './dialogs';
import { icons } from './icons';
import { formatSize } from '../files';
import type { FileMeta } from '../storage';

interface Node {
  name: string;
  dirs: Map<string, Node>;
  files: FileMeta[];
}

export interface SidebarHandlers {
  onOpen(id: string): void;
  onDelete(id: string): void;
  onPickFiles(): void;
  onPickFolder(): void;
  onQuick(): void;
}

export class Sidebar {
  readonly root = el('aside', 'sidebar');
  private tree = el('div', 'tree');
  private collapsed = new Set<string>();
  private files: FileMeta[] = [];
  private activeId: string | null = null;

  constructor(private h: SidebarHandlers) {
    const head = el('div', 'side-head', '<span class="side-title">Файлы</span>');
    const addF = el('button', 'icon-btn', icons.plus);
    addF.title = addF.ariaLabel = 'Открыть файл';
    addF.onclick = h.onPickFiles;
    const addD = el('button', 'icon-btn', icons.folder);
    addD.title = addD.ariaLabel = 'Открыть папку';
    addD.onclick = h.onPickFolder;
    const q = el('button', 'icon-btn', icons.search);
    q.title = q.ariaLabel = 'Быстрое открытие (⌘P)';
    q.onclick = h.onQuick;
    head.append(q, addF, addD);
    this.root.append(head, this.tree);
    this.tree.innerHTML = '<div class="skeleton-list"><i></i><i></i><i></i><i></i></div>';
  }

  render(files: FileMeta[], activeId: string | null): void {
    this.files = files;
    this.activeId = activeId;
    this.draw();
  }
  setActive(id: string | null): void {
    this.activeId = id;
    this.tree.querySelectorAll('.row.file').forEach((r) => r.classList.toggle('active', (r as HTMLElement).dataset.id === id));
  }

  private draw(): void {
    if (!this.files.length) {
      this.tree.innerHTML = '<p class="empty">Нет файлов.<br>Нажмите «+», чтобы открыть файл из приложения «Файлы».</p>';
      return;
    }
    const root: Node = { name: '', dirs: new Map(), files: [] };
    for (const f of [...this.files].sort((a, b) => a.path.localeCompare(b.path))) {
      const parts = f.path.split('/');
      let n = root;
      for (const p of parts.slice(0, -1)) {
        if (!n.dirs.has(p)) n.dirs.set(p, { name: p, dirs: new Map(), files: [] });
        n = n.dirs.get(p)!;
      }
      n.files.push(f);
    }
    const frag = document.createDocumentFragment();
    const walk = (n: Node, depth: number, prefix: string, out: Node[] = []) => {
      for (const d of [...n.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
        const key = prefix + d.name + '/';
        const open = !this.collapsed.has(key);
        const row = el('div', `row dir${open ? ' open' : ''}`);
        row.style.paddingLeft = `${10 + depth * 16}px`;
        row.innerHTML = `<span class="chev">${icons.chevron}</span><span class="label">${esc(d.name)}</span>`;
        row.onclick = () => {
          if (open) this.collapsed.add(key);
          else this.collapsed.delete(key);
          this.draw();
        };
        frag.append(row);
        if (open) walk(d, depth + 1, key);
      }
      for (const f of n.files) {
        const row = el('div', `row file${f.id === this.activeId ? ' active' : ''}`);
        row.dataset.id = f.id;
        row.style.paddingLeft = `${10 + depth * 16 + 22}px`;
        row.innerHTML = `<span class="label">${esc(f.name)}</span><span class="meta">${formatSize(f.size)}</span>`;
        const del = el('button', 'row-del', icons.trash);
        del.title = del.ariaLabel = 'Удалить из приложения';
        del.onclick = (e) => {
          e.stopPropagation();
          this.h.onDelete(f.id);
        };
        row.append(del);
        row.onclick = () => this.h.onOpen(f.id);
        frag.append(row);
      }
      return out;
    };
    walk(root, 0, '');
    this.tree.replaceChildren(frag);
  }
}
