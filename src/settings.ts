import { DEFAULT_MONO } from './config';
import { kvGet, kvSet } from './storage';
import type { ThemeMode } from './themes';

export interface Settings {
  fontSize: number;
  fontFamily: string;
  wrap: boolean;
  lineNumbers: boolean;
  fixedLineNumbers: boolean; // keep line numbers pinned during horizontal scroll
  theme: ThemeMode;
  installHintShown: boolean;
  sidebarOpen: boolean; // iPad / wide layouts
}
export const DEFAULT_SETTINGS: Settings = {
  fontSize: 14,
  fontFamily: DEFAULT_MONO,
  wrap: false,
  lineNumbers: true,
  fixedLineNumbers: true,
  theme: 'system',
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
export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  void kvSet('settings', { ...settings });
  listeners.forEach((l) => l(key));
}
