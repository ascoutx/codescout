import { DEFAULT_MONO, EDITING_AVAILABLE, FONT_BASE } from './config';
import { kvGet, kvSet } from './storage';
import type { LangSetting } from './i18n';
import type { ThemeMode } from './themes';

export interface Settings {
  fontSize: number;
  fontFamily: string;
  wrap: boolean;
  lineNumbers: boolean;
  fixedLineNumbers: boolean; // keep line numbers pinned during horizontal scroll
  foldGutter: boolean; // fold markers column
  foldPinned: boolean; // keep the fold column pinned during horizontal scroll
  copyAllButton: boolean; // 'copy whole file' toolbar button
  editing: boolean; // editing mode (off by default)
  theme: ThemeMode;
  language: LangSetting;
  installHintShown: boolean;
  sidebarOpen: boolean; // iPad / wide layouts
}
export const DEFAULT_SETTINGS: Settings = {
  fontSize: FONT_BASE,
  fontFamily: DEFAULT_MONO,
  wrap: false,
  lineNumbers: true,
  fixedLineNumbers: true,
  foldGutter: true,
  foldPinned: true,
  copyAllButton: false,
  editing: false,
  theme: 'system',
  language: 'auto',
  installHintShown: false,
  sidebarOpen: true,
};

export const settings: Settings = { ...DEFAULT_SETTINGS };
type Listener = (key: keyof Settings) => void;
const listeners = new Set<Listener>();

export async function loadSettings(): Promise<void> {
  Object.assign(settings, await kvGet<Partial<Settings>>('settings'));
}
export function onSetting(fn: Listener): void {
  listeners.add(fn);
}
export const editingOn = () => EDITING_AVAILABLE && settings.editing;

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  settings[key] = value;
  const saved = kvSet('settings', { ...settings });
  listeners.forEach((l) => l(key));
  return saved;
}
