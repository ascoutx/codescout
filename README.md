# Codescout

Учебный PWA-просмотрщик кода и текстовых файлов для iPhone/iPad (Safari → «На экран „Домой“»).
Режим только для чтения; редактирование реализовано, но выключено флагом.
Бывшее рабочее название — Lectio. Название, логотип и иконки — собственные (`scripts/assets/logo.svg`). Название меняется одной константой `APP_NAME` в `src/config.ts`.

## Запуск

```bash
npm install
npm run dev        # разработка
npm run build      # tsc --noEmit + vite build (+ service worker)
npm run preview    # раздача сборки, http://localhost:4173
npm run icons      # перегенерировать иконки из scripts/assets/logo.svg (sharp)
npm run splash     # перегенерировать заставки и <link> в index.html
npm run themes     # пересобрать src/themes/*.json из установленного VS Code
```

## Стек (и почему)
- **Чистый TypeScript + DOM**, без UI-фреймворка: интерфейс небольшой (панель, вкладки, статус-строка, диалоги), весь тяжёлый UI — это CodeMirror.
- **CodeMirror 6** (Monaco не работает на сенсорных устройствах), **Shiki** в Web Worker (грамматики TextMate → `Decoration.mark` с inline-цветом), **vite-plugin-pwa**, **idb**.
- Токены Shiki ставятся как декорации, поэтому цвета — это цвета темы VS Code, а не приближение через Lezer. Исключение: VS Code дополнительно красит часть идентификаторов семантической подсветкой (language server), её здесь нет.
- Свёртка блоков — по отступам (Lezer-грамматик нет).
- Хранилище — **IndexedDB**, не OPFS: `createWritable()` и синхронные handle в iOS Safari 16.4–17 нестабильны, а файлы ≤5 МБ в IndexedDB помещаются. Вызывается `navigator.storage.persist()`.

## Темы
«Dark 2026» и «Light 2026» взяты из установленного VS Code **1.146.0**:
`/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/theme-defaults/themes/2026-dark.json` и `2026-light.json` (перечислены в `contributes.themes` расширения `theme-defaults`). Цепочка `include` (`dark_modern` → `dark_plus` → `dark_vs`, аналогично для светлой) развёрнута скриптом `scripts/build-themes.mjs` в `src/themes/dark-2026.json` и `light-2026.json`. Исходники принадлежат проекту [microsoft/vscode](https://github.com/microsoft/vscode), лицензия MIT.
Из блока `colors` в CSS-переменные выводятся фон, боковая панель, вкладки, статус-строка, рамки, выделение, номера строк и т.д. (`src/themes.ts`). Переключатель: Светлая / Тёмная / Системная; `<meta name="theme-color">` обновляется.

## Структура
```
src/main.ts            оркестрация: вкладки, сессия, диалоги, горячие клавиши
src/editor.ts          CodeMirror, декорации Shiki, свёртка, поиск, pinch-zoom
src/highlight.worker.ts, highlight-client.ts, shiki-setup.ts   токенизация в worker
src/languages.ts       определение языка + ленивые грамматики (по чанку на язык)
src/storage.ts, files.ts, settings.ts    IndexedDB, импорт файлов, настройки
src/pwa.ts, install-hint.ts              SW и баннер обновления, подсказка установки
src/editing.ts         режим правки (грузится только если включён)
src/ui/                sidebar, tabs, statusbar, toolbar, dialogs, icons
scripts/               build-themes, generate-icons, generate-splash
```

## Подсветка больших файлов
Файлы ≤1 МБ токенизируются целиком (по 200 строк, прогрессивно, с debounce при правке). Файлы >1 МБ — только видимая область ±150 строк; состояние грамматики передаётся между блоками и кэшируется (контрольные точки). Файлы >5 МБ и бинарные (есть NUL-байты) не открываются, не-UTF-8 — тоже, с сообщением.

## Включение редактирования
Настройки → «Редактирование кода» (по умолчанию выключено; приложение перезагрузится, вкладки сохраняются). Тогда: редактор редактируемый, история правок, индикатор изменённой вкладки, автосохранение в IndexedDB (600 мс), кнопка «Экспорт» (Web Share API с файлом, запасной вариант — скачивание), подтверждение закрытия неэкспортированной вкладки, панель Tab/скобки/стрелки/undo над клавиатурой (по `visualViewport`). При выключенном режиме редактор `readOnly` и не фокусируется (клавиатура не появляется), `src/editing.ts` не загружается. Полностью убрать функцию из сборки: `EDITING_AVAILABLE = false` в `src/config.ts`.

## Языки
Интерфейс: English (по умолчанию), Русский, 中文. При «Автоматически» берётся первый системный язык из `navigator.languages`: русский или китайский включаются, если система на них, иначе английский. Язык можно выбрать вручную в Настройках (приложение перезагрузится). Тексты — в `src/i18n.ts`.

## Установка на iPhone/iPad
Safari → «Поделиться» → «На экран „Домой“». В обычной вкладке один раз показывается подсказка; в установленном режиме — нет. (`beforeinstallprompt` в iOS нет и не используется.)

## Проверка на устройстве (нужен HTTPS для service worker)
1. **Деплой/туннель.** Любой статический хостинг по HTTPS: `npm run build`, затем содержимое `dist/` в GitHub Pages / Cloudflare Pages (`base: './'` работает и из подпути). Либо туннель к `npm run preview` (`cloudflared tunnel --url http://localhost:4173`). Деплой сам по себе не выполняется.
2. **Локальный HTTPS (mkcert).** `brew install mkcert && mkcert -install && mkcert <IP-мака> localhost`; в `vite.config.ts` добавьте `server.https` с полученными файлами (папка `certs/` в `.gitignore`), запустите `npx vite --host`. Чтобы iPhone доверял сертификату, установите корневой CA mkcert на устройство (Настройки → Основные → VPN и управление устройством, затем Доверие для корневых сертификатов).

## Заставки и иконки
`npm run splash` создаёт 80 PNG (20 устройств × светлая/тёмная × портрет/ландшафт) в `public/splash/` и вставляет `apple-touch-startup-image` между маркерами `splash:start/end` в `index.html`. Для новых моделей добавьте строку в массив `devices` скрипта. Иконки — без прозрачности (180/167/152, 192/512, maskable 512, favicon).

## Известные ограничения iOS
- Нет File System Access API: файлы копируются в приложение (изменения на исходный файл не возвращаются; повторный выбор файла с тем же путём обновляет копию). `webkitdirectory` зависит от версии iOS; при отказе открывайте файлы по одному.
- Нет Web Share Target, `file_handlers`, `launchQueue`, `navigator.vibrate`.
- Заставки запуска iOS кэширует жёстко: после смены переустановите иконку.
- Хранилище PWA iOS может очищаться при долгом неиспользовании; `persist()` не гарантирует обратного.
- Сочетания Cmd+F/P/G/C с внешней клавиатурой: обработчики есть, но будут ли они доходить до страницы в standalone-режиме, на реальном устройстве НЕ проверено (Safari может перехватывать часть комбинаций). Cmd+C по выделенному тексту работает системно.

## Публикация на GitHub Pages
Workflow `.github/workflows/pages.yml` собирает проект и публикует `dist/` при пуше в `main`. Один раз включите Pages: репозиторий → Settings → Pages → Source: **GitHub Actions**. Адрес: `https://<user>.github.io/<repo>/`. Откройте его в Safari на iPhone → «На экран „Домой“» → приложение работает офлайн (после первого открытия по сети).
