// Keeps an uploaded wallpaper in IndexedDB so localStorage only stores a short marker.
const DB_NAME = 'ztab';
const STORE = 'files';
const KEY = 'wallpaper';
let database: Promise<IDBDatabase> | undefined;

function open() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('IndexedDB is blocked'));
    });
    database.catch(() => {
      database = undefined;
    });
  }
  return database;
}

export async function saveWallpaper(blob: Blob) {
  const transaction = (await open()).transaction(STORE, 'readwrite');
  transaction.objectStore(STORE).put(blob, KEY);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export async function loadWallpaper(): Promise<Blob | null> {
  const request = (await open()).transaction(STORE).objectStore(STORE).get(KEY);
  const value = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return value instanceof Blob ? value : null;
}

export async function fileStore(mode: IDBTransactionMode) {
  return (await open()).transaction(STORE, mode).objectStore(STORE);
}
