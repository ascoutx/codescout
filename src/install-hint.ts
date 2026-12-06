import { APP_NAME } from './config';
import { t } from './i18n';
import { isIOS, isStandalone } from './pwa';
import { setSetting, settings } from './settings';
import { el } from './ui/dialogs';
import { icons } from './ui/icons';

/** One-time, dismissible hint in a regular Safari tab (never in the installed app; iOS has no install prompt event). */
export function maybeShowInstallHint(): void {
  if (isStandalone() || !isIOS() || settings.installHintShown) return;
  setSetting('installHintShown', true);
  const box = el('div', 'install-hint');
  box.innerHTML = `
    <svg class="hint-art" viewBox="0 0 120 64" aria-hidden="true">
      <rect x="1" y="1" width="118" height="62" rx="10" fill="none" stroke="currentColor" opacity=".35"/>
      <rect x="14" y="40" width="26" height="16" rx="4" fill="currentColor" opacity=".15"/>
      <g transform="translate(60 8)" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 22V4M-6 9l6-6 6 6M-9 14h-2a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h22a2 2 0 0 0 2-2V16a2 2 0 0 0-2-2h-2"/>
      </g>
      <g transform="translate(88 36)" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round"><rect x="-8" y="-8" width="16" height="16" rx="4"/><path d="M0-3v6M-3 0h6"/></g>
    </svg>
    <div class="hint-text"><b>${t('installTitle', { app: APP_NAME })}</b><br>${t('installBody', { icon: icons.share })}</div>`;
  const ok = el('button', 'btn', t('gotIt'));
  ok.onclick = () => box.remove();
  box.append(ok);
  document.body.append(box);
}
