/**
 * A very small IndexedDB wrapper for the offline waiting list: one database, one store, keyed by
 * "id". Every call rejects (never throws synchronously) when storage is blocked, missing or full,
 * so callers can fall back to sending straight away.
 */

const DB_NAME = "mci-offline";
const STORE = "queue";
const VERSION = 1;

let opening: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("Storage error"));
  });
}

function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      if (typeof indexedDB === "undefined") throw new Error("This browser cannot keep work on the phone");
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "id" });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      r.onerror = () => reject(r.error ?? new Error("Storage could not be opened"));
      r.onblocked = () => reject(new Error("Storage is blocked"));
    } catch (e) {
      reject(e);
    }
  }).catch((e: unknown) => {
    opening = null;
    throw e;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  const tx = db.transaction(STORE, mode);
  const result = req(fn(tx.objectStore(STORE)));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Storage error"));
    tx.onabort = () => reject(tx.error ?? new Error("Storage was full or blocked"));
  });
  return result;
}

export const idbAll = <T>() => run<T[]>("readonly", (s) => s.getAll() as IDBRequest<T[]>);
export const idbPut = (value: unknown) => run("readwrite", (s) => s.put(value)).then(() => undefined);
export const idbDelete = (id: string) => run("readwrite", (s) => s.delete(id)).then(() => undefined);
