import { ref } from 'vue';
import type { Bookmark } from '../types';

export interface RecentEntry {
  id: string;
  name: string;
  url: string;
  src?: string;
  openedAt: number;
}

const STORAGE_KEY = 'ztab:recent-opened:v1';
const LIMIT = 20;

function readRecent(): RecentEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (entry): entry is RecentEntry =>
          entry &&
          typeof entry.id === 'string' &&
          typeof entry.name === 'string' &&
          typeof entry.url === 'string' &&
          /^https?:\/\//i.test(entry.url) &&
          Number.isFinite(entry.openedAt),
      )
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

export const recentOpened = ref<RecentEntry[]>(readRecent());

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recentOpened.value));
  } catch {
    // Recent history is optional; blocked or full storage must not interrupt navigation.
  }
}

export function recordRecent(item: Bookmark) {
  if (item.type !== 'icon' || !item.url || !/^https?:\/\//i.test(item.url)) return;
  recentOpened.value = [
    {
      id: item.id,
      name: item.name,
      url: item.url,
      ...(item.src ? { src: item.src } : {}),
      openedAt: Date.now(),
    },
    ...recentOpened.value.filter((entry) => entry.id !== item.id),
  ].slice(0, LIMIT);
  persist();
}

export function clearRecent() {
  recentOpened.value = [];
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // The in-memory list is still cleared for this session.
  }
}

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  recentOpened.value = readRecent();
});
