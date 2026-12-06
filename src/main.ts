import './styles.css';
import { APP_NAME, FONT_BASE, FONT_MAX, FONT_MIN } from './config';
import { Editor } from './editor';
import { filesFromDrop, importFiles } from './files';
import { maybeShowInstallHint } from './install-hint';
import { langDisplayName } from './languages';
import { setLang, t, type LangSetting } from './i18n';
import { initPwa, isStandalone } from './pwa';
import { editingOn, loadSettings, onSetting, setSetting, settings } from './settings';
import { deleteFile, getFile, getText, hideFromRecent, kvGet, kvSet, listFiles, requestPersistence, touchFile, type FileMeta, type Session } from './storage';
import { applyTheme, resolveTheme, type ThemeMode, type ThemeName } from './themes';
import { closeTopSheet, el, esc, openSheet, promptLine, showHud, toast } from './ui/dialogs';
import { icons } from './ui/icons';
import { Sidebar } from './ui/sidebar';
import { StatusBar } from './ui/statusbar';
import { Tabs } from './ui/tabs';
import { Toolbar } from './ui/toolbar';
import type { EditorState } from '@codemirror/state';

interface Tab {
  meta: FileMeta;
  state: EditorState | null;
  scrollTop: number;
  anchor: number;
  head: number;
  dirty: boolean;
  hlTheme: string | null;
}

const tabs: Tab[] = [];
let activeId: string | null = null;
let library: FileMeta[] = [];
let currentTheme: ThemeName = 'Dark 2026';
let activationToken = 0;
let editingApi: { onChange(): void } | null = null;
const wide = matchMedia('(min-width: 768px)');

await loadSettings(); // editor construction below depends on settings (editing mode)
setLang(settings.language);

/* ---------- DOM skeleton ---------- */
const app = document.getElementById('app')!;
document.title = APP_NAME;
const sidebar = new Sidebar({
  onOpen: (id) => {
    void openById(id);
    if (!wide.matches) setDrawer(false);
  },
  onDelete: (id) => void removeFromApp(id),
  onPickFiles: () => pickFiles.click(),
  onPickFolder: () => pickFolder.click(),
  onQuick: () => quickOpen(),
});
const scrim = el('div', 'drawer-scrim');
scrim.onclick = () => setDrawer(false);
const main = el('main', 'main');
const toolbar = new Toolbar({
  menu: () => (wide.matches ? setSidebarOpen(!settings.sidebarOpen) : setDrawer(!app.classList.contains('drawer-open'))),
  find: () => editor.toggleSearch(),
  goto: () => gotoDialog(),
  copySel: () => void copy(editor.selectedText(), t('selCopied'), t('nothingSel')),
  copyAll: () => void copy(editor.fullText(), t('fileCopied'), ''),
  settings: () => settingsDialog(),
});
const tabsView = new Tabs({ onSelect: (id) => void activate(id), onClose: (id) => void closeTab(id) });
const editorHost = el('div', 'editor-host');
const welcome = el('div', 'welcome');
const skeleton = el('div', 'skeleton-editor', '<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>');
const status = new StatusBar(() => setSetting('wrap', !settings.wrap));
main.append(toolbar.root, tabsView.root, editorHost, status.root);
editorHost.append(welcome);
app.append(sidebar.root, scrim, main);

const pickFiles = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true });
const pickFolder = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true });
pickFolder.setAttribute('webkitdirectory', '');
pickFolder.setAttribute('directory', '');
document.body.append(pickFiles, pickFolder);
for (const inp of [pickFiles, pickFolder]) {
  inp.onchange = async () => {
    const files = [...(inp.files ?? [])];
    inp.value = '';
    await ingest(files);
  };
}

const editor = new Editor(editorHost, {
  onSelection: (st) => updateStatus(st),
  onChange: () => {
    const t = activeTab();
    if (t && editingOn()) editingApi?.onChange();
  },
  onZoom: (n) => setSetting('fontSize', n),
  onHighlightError: (m) => console.warn('highlight:', m),
});
editorHost.append(skeleton);
skeleton.hidden = true;
editor.view.dom.hidden = true;

/* ---------- helpers ---------- */
const activeTab = () => tabs.find((t) => t.meta.id === activeId) ?? null;

function setDrawer(open: boolean) {
  app.classList.toggle('drawer-open', open);
}
function setSidebarOpen(open: boolean) {
  setSetting('sidebarOpen', open);
}
function applySidebarState() {
  app.classList.toggle('sidebar-hidden', !settings.sidebarOpen);
}

async function copy(text: string, ok: string, empty: string) {
  if (!text) return toast(empty || t('fileEmpty'));
  try {
    await navigator.clipboard.writeText(text);
    toast(ok);
  } catch {
    // Fallback for contexts where the async Clipboard API is refused
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0;font-size:16px';
    document.body.append(ta);
    ta.select();
    const done = document.execCommand('copy');
    ta.remove();
    toast(done ? ok : t('copyFailed'));
  }
}

function updateStatus(st?: EditorState) {
  const t = activeTab();
  if (!t) return status.update({ line: 0, col: 0, selected: 0 }, null, null, settings.wrap);
  const s = (st ?? editor.view.state).selection.main;
  const line = (st ?? editor.view.state).doc.lineAt(s.head);
  status.update({ line: line.number, col: s.head - line.from + 1, selected: Math.abs(s.to - s.from) }, langDisplayName(t.meta.lang), t.meta.size, settings.wrap);
}

function renderTabs() {
  tabsView.render(
    tabs.map((t) => ({ id: t.meta.id, name: t.meta.name, path: t.meta.path, dirty: t.dirty })),
    activeId,
  );
  toolbar.title.textContent = tabs.length ? '' : APP_NAME;
  toolbar.setDocActionsEnabled(!!activeTab());
  tabsView.root.hidden = tabs.length === 0;
}

let saveTimer = 0;
function snapshotActive() {
  const t = activeTab();
  if (!t || editor.view.dom.hidden) return;
  t.state = editor.view.state;
  t.scrollTop = editor.view.scrollDOM.scrollTop;
  const s = t.state.selection.main;
  t.anchor = s.anchor;
  t.head = s.head;
}
function persistSession() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    snapshotActive();
    const s: Session = { active: activeId, tabs: tabs.map((t) => ({ id: t.meta.id, scrollTop: t.scrollTop, anchor: t.anchor, head: t.head })) };
    void kvSet('session', s);
  }, 400);
}

/* ---------- tab logic ---------- */
async function openById(id: string, restore?: Partial<Tab>) {
  let t = tabs.find((x) => x.meta.id === id);
  if (!t) {
    const meta = library.find((f) => f.id === id) ?? (await getFile(id));
    if (!meta) return;
    t = { meta, state: null, scrollTop: 0, anchor: 0, head: 0, dirty: false, hlTheme: null, ...restore };
    tabs.push(t);
  }
  await activate(id);
  void touchFile(id);
}

async function activate(id: string) {
  const token = ++activationToken;
  snapshotActive();
  const t = tabs.find((x) => x.meta.id === id);
  if (!t) return;
  activeId = id;
  renderTabs();
  sidebar.setActive(id);
  welcome.hidden = true;
  if (!t.state) {
    skeleton.hidden = false;
    editor.view.dom.hidden = true;
    const text = (await getText(id)) ?? '';
    if (token !== activationToken) return;
    t.state = editor.createState(text, { anchor: t.anchor, head: t.head });
  }
  skeleton.hidden = true;
  editor.view.dom.hidden = false;
  const hasColors = t.hlTheme === currentTheme;
  editor.show(t.state, t.meta.lang, currentTheme, hasColors);
  t.hlTheme = currentTheme;
  const top = t.scrollTop;
  requestAnimationFrame(() => requestAnimationFrame(() => (editor.view.scrollDOM.scrollTop = top)));
  updateStatus();
  persistSession();
}

async function closeTab(id: string) {
  const i = tabs.findIndex((t) => t.meta.id === id);
  if (i < 0) return;
  if (tabs[i].dirty && !confirm(t('confirmCloseDirty', { name: tabs[i].meta.name }))) return;
  const wasActive = id === activeId;
  tabs.splice(i, 1);
  if (wasActive) {
    activeId = null;
    const next = tabs[Math.min(i, tabs.length - 1)];
    if (next) await activate(next.meta.id);
    else showWelcome();
  }
  renderTabs();
  persistSession();
}

function showWelcome() {
  activeId = null;
  editor.view.dom.hidden = true;
  welcome.hidden = false;
  sidebar.setActive(null);
  updateStatus();
  renderWelcome();
  renderTabs();
}

async function removeFromApp(id: string) {
  const f = library.find((x) => x.id === id);
  if (!f || !confirm(t('confirmRemove', { name: f.name }))) return;
  const i = tabs.findIndex((t) => t.meta.id === id);
  if (i >= 0) {
    tabs[i].dirty = false;
    await closeTab(id);
  }
  await deleteFile(id);
  await refreshLibrary();
}

async function refreshLibrary() {
  library = await listFiles();
  sidebar.render(library, activeId);
  renderWelcome();
}

async function ingest(files: File[]) {
  if (!files.length) return;
  toast(files.length > 20 ? t('importingN', { n: files.length }) : t('importing'), 1500);
  const res = await importFiles(files);
  await refreshLibrary();
  if (res.rejected.length) {
    const s = openSheet(t('cantOpen'));
    s.body.innerHTML = `<ul class="reject">${res.rejected.slice(0, 50).map((r) => `<li><b>${esc(r.name)}</b><br><span>${esc(r.reason)}</span></li>`).join('')}</ul>${res.rejected.length > 50 ? `<p class="muted">${t('andMore', { n: res.rejected.length - 50 })}</p>` : ''}`;
  }
  if (res.added.length) {
    library = await listFiles();
    // replaced files: drop stale editor state so the new content shows
    for (const a of res.added) {
      const t = tabs.find((x) => x.meta.id === a.id);
      if (t) Object.assign(t, { meta: a, state: null, hlTheme: null });
    }
    await openById(res.added[0].id);
    if (!wide.matches) setDrawer(false);
  }
}

function renderWelcome() {
  const recent = library.filter((f) => !f.hideRecent).sort((a, b) => b.openedAt - a.openedAt).slice(0, 8);
  welcome.innerHTML = `
    <div class="welcome-inner">
      <img class="logo" src="icons/icon-192.png" alt="" width="84" height="84">
      <h1>${esc(APP_NAME)}</h1>
      <p class="muted">${t('tagline')}</p>
      <div class="welcome-actions"></div>
      ${recent.length ? `<h2>${t('recent')}</h2><div class="recent"></div>` : `<p class="muted hint">${t('welcomeHint')}</p>`}
    </div>`;
  const actions = welcome.querySelector('.welcome-actions')!;
  const b1 = el('button', 'btn primary', t('openFile'));
  b1.onclick = () => pickFiles.click();
  const b2 = el('button', 'btn', t('openFolder'));
  b2.onclick = () => pickFolder.click();
  actions.append(b1, b2);
  const rec = welcome.querySelector('.recent');
  for (const f of recent) {
    const row = el('div', 'recent-row');
    const r = el('button', 'recent-item', `<span class="ri-name">${esc(f.name)}</span><span class="ri-path">${esc(f.path)}</span>`);
    r.onclick = () => void openById(f.id);
    const x = el('button', 'icon-btn recent-x', icons.close);
    x.title = x.ariaLabel = t('removeRecent');
    x.onclick = async () => {
      await hideFromRecent(f.id);
      f.hideRecent = true;
      renderWelcome();
    };
    row.append(r, x);
    rec?.append(row);
  }
}

/* ---------- dialogs ---------- */
function gotoDialog() {
  if (!activeTab()) return;
  promptLine(t('gotoTitle'), t('lineRange', { n: editor.view.state.doc.lines }), (v) => {
    const [l, c] = v.split(':').map((n) => parseInt(n, 10));
    if (l) editor.gotoLine(l, c || 1);
  });
}

function quickOpen() {
  const s = openSheet(t('quickOpenTitle'));
  const input = el('input', 'text-input');
  input.type = 'search';
  input.placeholder = t('fileName');
  input.autocapitalize = 'off';
  input.setAttribute('autocorrect', 'off');
  const list = el('div', 'qo-list');
  s.body.append(input, list);
  const draw = () => {
    const q = input.value.toLowerCase();
    const open = new Set(tabs.map((t) => t.meta.id));
    const items = library
      .filter((f) => !q || f.path.toLowerCase().includes(q))
      .sort((a, b) => Number(open.has(b.id)) - Number(open.has(a.id)) || b.openedAt - a.openedAt)
      .slice(0, 50);
    list.replaceChildren(
      ...items.map((f) => {
        const b = el('button', 'recent-item', `<span class="ri-name">${esc(f.name)}${open.has(f.id) ? ' •' : ''}</span><span class="ri-path">${esc(f.path)}</span>`);
        b.onclick = () => {
          s.close();
          void openById(f.id);
        };
        return b;
      }),
    );
    if (!items.length) list.innerHTML = `<p class="muted">${t('nothingFound')}</p>`;
  };
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') (list.querySelector('.recent-item') as HTMLElement | null)?.click();
  };
  draw();
  setTimeout(() => input.focus(), 120);
}

function settingsDialog() {
  const s = openSheet(t('settings'));
  const b = s.body;
  b.innerHTML = `
    <label class="field"><span>${t('theme')}</span>
      <div class="seg" data-k="theme">
        <button data-v="light">${t('light')}</button><button data-v="dark">${t('dark')}</button><button data-v="system">${t('system')}</button>
      </div></label>
    <label class="field"><span>${t('language')}</span>
      <select class="text-input" id="lang">
        <option value="auto">${t('langAuto')}</option><option value="en">English</option><option value="ru">Русский</option><option value="zh">中文</option>
      </select></label>
    <label class="field"><span>${t('zoom', { n: `<b id="fs-val">${Math.round((settings.fontSize / FONT_BASE) * 100)}</b>` })}</span>
      <input type="range" id="fs" min="${FONT_MIN}" max="${FONT_MAX}" step="0.1" value="${settings.fontSize}"></label>
    <label class="field"><span>${t('mono')}</span>
      <input class="text-input" id="ff" value="${esc(settings.fontFamily)}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="field row"><span>${t('wrap')}</span><input type="checkbox" id="wrap" ${settings.wrap ? 'checked' : ''}></label>
    <label class="field row"><span>${t('lineNumbers')}</span><input type="checkbox" id="ln" ${settings.lineNumbers ? 'checked' : ''}></label>
    <label class="field row sub" id="ln-fixed-row"><span>${t('pinLN')}</span><input type="checkbox" id="lnf" ${settings.fixedLineNumbers ? 'checked' : ''}></label>
    <label class="field row"><span>${t('foldCol')}</span><input type="checkbox" id="fold" ${settings.foldGutter ? 'checked' : ''}></label>
    <label class="field row sub" id="fold-pin-row"><span>${t('pinFold')}</span><input type="checkbox" id="foldpin" ${settings.foldPinned ? 'checked' : ''}></label>
    <label class="field row"><span>${t('copyAllBtn')}</span><input type="checkbox" id="cpall" ${settings.copyAllButton ? 'checked' : ''}></label>
    <label class="field row"><span>${t('editing')}</span><input type="checkbox" id="edit" ${settings.editing ? 'checked' : ''}></label>
    <p class="muted">${t('settingsNote', { mode: editingOn() ? t('modeEdit') : t('modeRead') })}</p>`;
  const langSel = b.querySelector<HTMLSelectElement>('#lang')!;
  langSel.value = settings.language;
  langSel.onchange = async () => {
    await setSetting('language', langSel.value as LangSetting);
    location.reload(); // simplest way to re-render every string
  };
  const seg = b.querySelector<HTMLElement>('.seg')!;
  const mark = () => seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === settings.theme));
  mark();
  seg.onclick = (e) => {
    const v = (e.target as HTMLElement).dataset.v as ThemeMode | undefined;
    if (v) {
      setSetting('theme', v);
      mark();
    }
  };
  const fs = b.querySelector<HTMLInputElement>('#fs')!;
  fs.oninput = () => {
    b.querySelector('#fs-val')!.textContent = String(Math.round((parseFloat(fs.value) / FONT_BASE) * 100));
    setSetting('fontSize', parseFloat(fs.value));
  };
  b.querySelector<HTMLInputElement>('#ff')!.onchange = (e) => setSetting('fontFamily', (e.target as HTMLInputElement).value.trim() || settings.fontFamily);
  const foldPin = b.querySelector<HTMLInputElement>('#foldpin')!;
  const syncFold = () => {
    foldPin.disabled = !settings.foldGutter;
    b.querySelector('#fold-pin-row')!.classList.toggle('disabled', !settings.foldGutter);
  };
  syncFold();
  b.querySelector<HTMLInputElement>('#fold')!.onchange = (e) => {
    setSetting('foldGutter', (e.target as HTMLInputElement).checked);
    syncFold();
  };
  foldPin.onchange = (e) => setSetting('foldPinned', (e.target as HTMLInputElement).checked);
  b.querySelector<HTMLInputElement>('#cpall')!.onchange = (e) => setSetting('copyAllButton', (e.target as HTMLInputElement).checked);
  b.querySelector<HTMLInputElement>('#edit')!.onchange = async (e) => {
    snapshotActive();
    persistSession();
    await new Promise((r) => setTimeout(r, 500)); // let the debounced session write run
    await setSetting('editing', (e.target as HTMLInputElement).checked);
    location.reload();
  };
  const lnf = b.querySelector<HTMLInputElement>('#lnf')!;
  const syncSub = () => {
    lnf.disabled = !settings.lineNumbers;
    b.querySelector('#ln-fixed-row')!.classList.toggle('disabled', !settings.lineNumbers);
  };
  syncSub();
  b.querySelector<HTMLInputElement>('#ln')!.onchange = (e) => {
    setSetting('lineNumbers', (e.target as HTMLInputElement).checked);
    syncSub();
  };
  lnf.onchange = (e) => setSetting('fixedLineNumbers', (e.target as HTMLInputElement).checked);
  b.querySelector<HTMLInputElement>('#wrap')!.onchange = (e) => setSetting('wrap', (e.target as HTMLInputElement).checked);
}

/* ---------- settings reactions ---------- */
function applyThemeSetting() {
  const next = resolveTheme(settings.theme);
  const changed = next !== currentTheme;
  currentTheme = next;
  applyTheme(next);
  if (changed && activeTab()) {
    editor.rehighlight(next);
    const t = activeTab()!;
    t.hlTheme = next;
  }
}
onSetting((k) => {
  if (k === 'theme') applyThemeSetting();
  if (k === 'fontSize' || k === 'fontFamily') editor.setFont(settings.fontSize, settings.fontFamily);
  if (k === 'wrap') {
    editor.setWrap(settings.wrap);
    updateStatus();
  }
  if (k === 'copyAllButton') toolbar.setCopyAllVisible(settings.copyAllButton);
  if (k === 'lineNumbers' || k === 'fixedLineNumbers' || k === 'foldGutter' || k === 'foldPinned') editor.setGutters(settings.lineNumbers, settings.fixedLineNumbers, settings.foldGutter, settings.foldPinned);
  if (k === 'sidebarOpen') applySidebarState();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => settings.theme === 'system' && applyThemeSetting());

/* ---------- keyboard shortcuts (hardware keyboard; may be swallowed by Safari) ---------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!closeTopSheet()) editor.closeSearch();
    return;
  }
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f' && activeTab()) (e.preventDefault(), editor.openSearch());
  else if (k === 'g' && activeTab()) (e.preventDefault(), e.shiftKey ? editor.prev() : gotoDialog());
  else if (k === 'p') (e.preventDefault(), quickOpen());
  else if (k === 'o') (e.preventDefault(), pickFiles.click());
  else if (k === 'c' && !window.getSelection()?.toString() && activeTab()) (e.preventDefault(), void copy(editor.selectedText(), t('copied'), ''));
});

/* ---------- drag & drop (iPad) ---------- */
addEventListener('dragover', (e: Event) => e.preventDefault());
addEventListener('drop', async (e: DragEvent) => {
  e.preventDefault();
  if (e.dataTransfer) await ingest(await filesFromDrop(e.dataTransfer));
});

/* ---------- scroll / lifecycle persistence ---------- */
editor.view.scrollDOM.addEventListener('scroll', () => {
  const t = activeTab();
  if (t) {
    t.scrollTop = editor.view.scrollDOM.scrollTop;
    persistSession();
  }
}, { passive: true });
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && persistSession());
addEventListener('pagehide', persistSession);

/* ---------- boot ---------- */
async function boot() {
  applySidebarState();
  toolbar.setCopyAllVisible(settings.copyAllButton);
  applyThemeSetting();
  settings.fontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, settings.fontSize));
  editor.setFont(settings.fontSize, settings.fontFamily);
  editor.setWrap(settings.wrap);
  editor.setGutters(settings.lineNumbers, settings.fixedLineNumbers, settings.foldGutter, settings.foldPinned);
  void requestPersistence();
  library = await listFiles();
  sidebar.render(library, null);
  renderWelcome();
  renderTabs();

  if (editingOn()) {
    const m = await import('./editing');
    editingApi = m.setupEditing({
      editor,
      toolbarExtra: toolbar.extra,
      active: () => (activeTab() ? { id: activeTab()!.meta.id, name: activeTab()!.meta.name, eol: activeTab()!.meta.eol } : null),
      setDirty: (id, d) => {
        const t = tabs.find((x) => x.meta.id === id);
        if (t && t.dirty !== d) (t.dirty = d, renderTabs());
      },
      onSaved: (id, size) => {
        const t = tabs.find((x) => x.meta.id === id);
        if (t) (t.meta.size = size, updateStatus());
      },
    });
  }

  const session = await kvGet<Session>('session');
  if (session) {
    for (const st of session.tabs) {
      const meta = library.find((f) => f.id === st.id);
      if (meta) tabs.push({ meta, state: null, scrollTop: st.scrollTop, anchor: st.anchor, head: st.head, dirty: false, hlTheme: null });
    }
    const target = tabs.find((t) => t.meta.id === session.active) ?? tabs[tabs.length - 1];
    if (target) await activate(target.meta.id);
    else renderTabs();
  }
  if (!tabs.length) showWelcome();
  maybeShowInstallHint();
}

// iOS: keep the layout tied to the visual viewport height changes (rotation) without page zoom
initPwa();
if (isStandalone()) initStatusBarTapScroll();
void boot();

/**
 * iOS scrolls only the page's own scroll view to the top when the status bar is tapped. The editor
 * scrolls inside its own element, so in the installed app the document gets a hidden scroll range
 * (parked at 60px); when iOS throws it to 0 we scroll the editor to the top and park it again.
 */
function initStatusBarTapScroll() {
  document.documentElement.classList.add('doc-scroll');
  document.body.append(el('div', 'scroll-spacer'));
  let touching = false;
  let timer = 0;
  let busy = false;
  let lastTop = 0;
  const park = () => scrollTo(0, 60);
  addEventListener('touchstart', () => (touching = true), { passive: true });
  const release = () => setTimeout(() => (touching = false), 150);
  addEventListener('touchend', release, { passive: true });
  addEventListener('touchcancel', release, { passive: true });
  // The page itself must never be dragged: only real scroll containers may scroll.
  addEventListener('touchmove', (e: TouchEvent) => {
    if (e.touches.length > 1) return;
    const box = (e.target as Element).closest<HTMLElement>('.cm-scroller, .welcome, .tree, .sheet-body, .qo-list, .tabs');
    if (!box || (box.scrollHeight <= box.clientHeight + 1 && !box.matches('.cm-scroller, .tabs'))) e.preventDefault();
  }, { passive: false });
  requestAnimationFrame(park);
  addEventListener('scroll', () => {
    clearTimeout(timer);
    if (!touching && !busy && scrollY < 55) {
      busy = true; // react once per status-bar tap, on the first frame of iOS's own animation
      const now = Date.now();
      if (lastTop && now - lastTop < 5000) {
        lastTop = 0; // second tap within 5 s goes back down
        showHud('Bottom', 'bottom');
        editor.scrollEdge('bottom');
      } else {
        lastTop = now;
        showHud('Top', 'top');
        editor.scrollEdge('top');
      }
    }
    timer = window.setTimeout(() => {
      busy = false;
      park();
    }, 450);
  }, { passive: true });
}
