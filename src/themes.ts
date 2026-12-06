import dark from './themes/dark-2026.json';
import light from './themes/light-2026.json';

export type ThemeName = 'Dark 2026' | 'Light 2026';
export type ThemeMode = 'light' | 'dark' | 'system';
type Colors = Record<string, string>;

export const THEMES: Record<ThemeName, { type: 'dark' | 'light'; colors: Colors }> = {
  'Dark 2026': { type: 'dark', colors: dark.colors as Colors },
  'Light 2026': { type: 'light', colors: light.colors as Colors },
};
/** Raw theme objects for shiki (imported in the worker). */
export const SHIKI_THEMES = [dark, light];

export function resolveTheme(mode: ThemeMode): ThemeName {
  if (mode === 'dark') return 'Dark 2026';
  if (mode === 'light') return 'Light 2026';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark 2026' : 'Light 2026';
}

/** Maps VS Code workbench colors onto CSS variables used by the whole UI. */
export function applyTheme(name: ThemeName): void {
  const { colors: c, type } = THEMES[name];
  const pick = (...keys: string[]) => keys.map((k) => c[k]).find(Boolean);
  const fg = pick('editor.foreground', 'foreground') ?? '#ccc';
  const vars: Record<string, string | undefined> = {
    bg: pick('editor.background'),
    fg,
    'fg-muted': pick('descriptionForeground', 'sideBar.foreground') ?? fg,
    'side-bg': pick('sideBar.background', 'editorGroupHeader.tabsBackground'),
    'side-fg': pick('sideBar.foreground', 'foreground') ?? fg,
    'side-title-fg': pick('sideBarTitle.foreground', 'sideBar.foreground') ?? fg,
    border: pick('sideBar.border', 'panel.border', 'contrastBorder', 'editorGroup.border') ?? '#8884',
    'tabs-bg': pick('editorGroupHeader.tabsBackground', 'sideBar.background'),
    'tab-bg': pick('tab.inactiveBackground', 'editorGroupHeader.tabsBackground'),
    'tab-fg': pick('tab.inactiveForeground') ?? fg,
    'tab-active-bg': pick('tab.activeBackground', 'editor.background'),
    'tab-active-fg': pick('tab.activeForeground') ?? fg,
    'tab-border': pick('tab.border', 'sideBar.border', 'panel.border') ?? '#8884',
    'tab-active-border': pick('tab.activeBorderTop', 'tab.activeBorder', 'focusBorder') ?? 'transparent',
    'status-bg': pick('statusBar.background', 'sideBar.background'),
    'status-fg': pick('statusBar.foreground', 'foreground') ?? fg,
    'status-border': pick('statusBar.border', 'panel.border') ?? 'transparent',
    sel: pick('editor.selectionBackground') ?? '#3b82f655',
    ln: pick('editorLineNumber.foreground'),
    'ln-active': pick('editorLineNumber.activeForeground') ?? fg,
    accent: pick('button.background', 'focusBorder', 'textLink.foreground'),
    'accent-fg': pick('button.foreground') ?? '#fff',
    link: pick('textLink.foreground', 'focusBorder'),
    focus: pick('focusBorder'),
    'input-bg': pick('input.background', 'editorWidget.background'),
    'input-fg': pick('input.foreground') ?? fg,
    'input-border': pick('input.border', 'panel.border') ?? '#8884',
    'list-hover': pick('list.hoverBackground') ?? '#8882',
    'list-active': pick('list.activeSelectionBackground', 'list.inactiveSelectionBackground') ?? '#8883',
    'list-active-fg': pick('list.activeSelectionForeground') ?? fg,
    'widget-bg': pick('editorWidget.background', 'sideBar.background'),
    'widget-border': pick('editorWidget.border', 'widget.border', 'panel.border') ?? '#8884',
    'find-match': pick('editor.findMatchBackground') ?? '#ea5c0055',
    'find-match-hl': pick('editor.findMatchHighlightBackground') ?? '#ea5c0033',
    shadow: pick('widget.shadow') ?? '#0006',
    error: pick('errorForeground') ?? '#f48771',
  };
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) if (v) root.style.setProperty(`--${k}`, v);
  root.style.colorScheme = type;
  root.dataset.theme = type;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = vars['tabs-bg'] ?? vars.bg ?? '#000';
}
