/**
 * Persistence in IndexedDB (via idb). OPFS is not used: createWritable() / main-thread sync access
 * handles are not reliable across iOS 16.4–17 Safari, and text files ≤5 MB fit IndexedDB fine.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface FileMeta {
  id: string;
  name: string;
  path: string; // relative path ("dir/sub/file.ts") or just name
  size: number; // bytes (UTF-8)
  lang: string | null;
  eol: '\n' | '\r\n';
  addedAt: number;
  openedAt: number;
  hideRecent?: boolean; // removed from the start screen's "recent" list (file stays in the app)
}
export interface SessionTab {
  id: string;
  scrollTop: number;
  anchor: number;
  head: number;
}
export interface Session {
  tabs: SessionTab[];
  active: string | null;
}
interface Schema extends DBSchema {
  files: { key: string; value: FileMeta; indexes: { path: string } };
  content: { key: string; value: { id: string; text: string } };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;
function db() {
  dbp ??= openDB<Schema>('lectio', 1, {
    upgrade(d) {
      d.createObjectStore('files', { keyPath: 'id' }).createIndex('path', 'path');
      d.createObjectStore('content', { keyPath: 'id' });
      d.createObjectStore('kv');
    },
  });
  return dbp;
}

export async function listFiles(): Promise<FileMeta[]> {
  return (await db()).getAll('files');
}
export async function getFile(id: string): Promise<FileMeta | undefined> {
  return (await db()).get('files', id);
}
export async function getText(id: string): Promise<string | undefined> {
  return (await (await db()).get('content', id))?.text;
}
export async function findByPath(path: string): Promise<FileMeta | undefined> {
  return (await db()).getFromIndex('files', 'path', path);
}
export async function putFile(meta: FileMeta, text: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['files', 'content'], 'readwrite');
  await Promise.all([tx.objectStore('files').put(meta), tx.objectStore('content').put({ id: meta.id, text }), tx.done]);
}
export async function putText(id: string, text: string, size: number): Promise<void> {
  const d = await db();
  const tx = d.transaction(['files', 'content'], 'readwrite');
  const meta = await tx.objectStore('files').get(id);
  if (meta) await tx.objectStore('files').put({ ...meta, size });
  await Promise.all([tx.objectStore('content').put({ id, text }), tx.done]);
}
export async function touchFile(id: string): Promise<void> {
  const d = await db();
  const m = await d.get('files', id);
  if (m) await d.put('files', { ...m, openedAt: Date.now(), hideRecent: false });
}
export async function hideFromRecent(id: string): Promise<void> {
  const d = await db();
  const m = await d.get('files', id);
  if (m) await d.put('files', { ...m, hideRecent: true });
}
export async function deleteFile(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['files', 'content'], 'readwrite');
  await Promise.all([tx.objectStore('files').delete(id), tx.objectStore('content').delete(id), tx.done]);
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}

/** Ask the browser not to evict our data. Safe to call where unsupported. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
