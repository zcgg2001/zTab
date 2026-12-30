import { ref, shallowRef } from 'vue';
import { fileStore } from './wallpaperStore';

interface Snapshot {
  time: number;
  bookmarks: number;
  json: string;
}

const key = 'snapshots:v1';
const interval = 30 * 60 * 1000;
let nextCapture = 0;
export const snapshots = shallowRef<Snapshot[]>([]);
export const snapshotsUnavailable = ref(false);

export async function updateSnapshots(previous?: string, force = false) {
  if (previous && !force && Date.now() < nextCapture) return true;
  try {
    const store = await fileStore(previous ? 'readwrite' : 'readonly');
    const request = store.get(key);
    let list: Snapshot[] = [];
    await new Promise<void>((resolve, reject) => {
      store.transaction.oncomplete = () => resolve();
      store.transaction.onabort = () => reject(store.transaction.error);
      request.onsuccess = () => {
        list = request.result ?? [];
        const time = Date.now();
        if (!previous || (!force && list.length && time < list[0].time + interval)) return;
        const data = JSON.parse(previous);
        delete data.preferences?.background;
        const json = JSON.stringify(data);
        if (list[0]?.json === json) return;
        const bookmarks = data.links.filter((item: { type: string }) => item.type === 'icon').length;
        list = [{ time, bookmarks, json }, ...list.slice(0, 4)];
        store.put(list, key);
      };
    });
    snapshots.value = list;
    nextCapture = (list[0]?.time ?? 0) + interval;
    snapshotsUnavailable.value = false;
    return true;
  } catch {
    snapshotsUnavailable.value = true;
    return false;
  }
}
