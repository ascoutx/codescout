import { LARGE_FILE_BYTES, MAX_FILE_BYTES } from './config';
import { detectLang } from './languages';
import { t } from './i18n';
import { findByPath, putFile, type FileMeta } from './storage';

export interface ImportResult {
  added: FileMeta[];
  rejected: { name: string; reason: string }[];
}

const SKIP_DIRS = /(^|\/)(node_modules|\.git|\.svn|\.hg|\.idea|\.vscode|__pycache__|dist|build|\.next|\.DS_Store)(\/|$)/;

function uuid(): string {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Reads, validates (binary / size / encoding) and stores files. Never throws. */
export async function importFiles(files: File[], onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  const res: ImportResult = { added: [], rejected: [] };
  const list = files.filter((f) => {
    const p = relPath(f);
    return !SKIP_DIRS.test(p) && f.name !== '.DS_Store';
  });
  let i = 0;
  for (const f of list) {
    onProgress?.(i++, list.length);
    const path = relPath(f);
    try {
      if (f.size > MAX_FILE_BYTES) {
        res.rejected.push({ name: path, reason: t('tooBig', { size: (f.size / 1048576).toFixed(1), max: MAX_FILE_BYTES / 1048576 }) });
        continue;
      }
      const buf = await f.arrayBuffer();
      const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 8192));
      if (head.includes(0)) {
        res.rejected.push({ name: path, reason: t('binary') });
        continue;
      }
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch {
        res.rejected.push({ name: path, reason: t('notUtf8') });
        continue;
      }
      const eol: '\n' | '\r\n' = text.includes('\r\n') ? '\r\n' : '\n';
      const existing = await findByPath(path);
      const now = Date.now();
      const meta: FileMeta = {
        id: existing?.id ?? uuid(),
        name: f.name,
        path,
        size: buf.byteLength,
        lang: detectLang(f.name),
        eol,
        addedAt: existing?.addedAt ?? now,
        openedAt: now,
      };
      await putFile(meta, text);
      res.added.push(meta);
    } catch (e) {
      res.rejected.push({ name: path, reason: t('readError', { e: String(e) }) });
    }
  }
  onProgress?.(list.length, list.length);
  return res;
}

function relPath(f: File): string {
  return (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
}

/** Collect files from a drop event, descending into dropped folders (webkitGetAsEntry). */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return [...dt.files];
  const walk = async (e: FileSystemEntry, prefix: string): Promise<void> => {
    if (SKIP_DIRS.test(prefix + e.name)) return;
    if (e.isFile) {
      const f = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no));
      if (prefix) Object.defineProperty(f, 'webkitRelativePath', { value: prefix + f.name });
      out.push(f);
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
        if (!batch.length) break;
        for (const c of batch) await walk(c, `${prefix}${e.name}/`);
      }
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}

export const isLarge = (bytes: number) => bytes > LARGE_FILE_BYTES;

export function formatSize(n: number): string {
  if (n < 1024) return `${n} ${t('unitB')}`;
  if (n < 1048576) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} ${t('unitKB')}`;
  return `${(n / 1048576).toFixed(1)} ${t('unitMB')}`;
}
