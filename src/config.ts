/** Working name of the app: change it here (also feeds index.html and the manifest). */
export const APP_NAME = 'Codescout';

/**
 * Editing mode. false = strictly read-only viewer: editor is readOnly and not
 * focusable (no on-screen keyboard), edit/export UI is not rendered and
 * src/editing.ts is never loaded. See README → "Enabling editing".
 */
export const EDITING_ENABLED = false;

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // refuse to open above this
export const LARGE_FILE_BYTES = 1 * 1024 * 1024; // above: viewport-only highlighting
export const FONT_MIN = 8;
export const FONT_MAX = 32;
export const DEFAULT_MONO = 'ui-monospace, "SF Mono", Menlo, monospace';
