import { registerSW } from 'virtual:pwa-register';
import { t } from './i18n';
import { el } from './ui/dialogs';

/** Service worker with a "prompt" update flow: banner → reload on tap. */
export function initPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      const bar = el('div', 'update-banner', `<span>${t('updateAvail')}</span>`);
      const btn = el('button', 'btn primary', t('update'));
      btn.onclick = () => void update(true);
      const later = el('button', 'btn', t('later'));
      later.onclick = () => bar.remove();
      bar.append(btn, later);
      document.body.append(bar);
    },
    onRegisteredSW(_url, reg) {
      // look for a new version whenever the app comes back to the foreground
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg?.update());
    },
    onRegisterError(e) {
      console.warn('SW registration failed', e);
    },
  });
}

export function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}
export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
