/** Working name of the app: change it here (also feeds index.html and the manifest). */
export const APP_NAME = 'Codescout';

/**
 * Whether the editing feature exists in this build. The user turns it on in Settings
 * ("Редактирование кода", off by default). With false the code is never loaded.
 */
export const EDITING_AVAILABLE = true;

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // refuse to open above this
export const LARGE_FILE_BYTES = 1 * 1024 * 1024; // above: viewport-only highlighting
export const FONT_MIN = 8;
export const FONT_MAX = 32;
export const DEFAULT_MONO = 'ui-monospace, "SF Mono", Menlo, monospace';
