import { computed, reactive, ref, watch } from 'vue';
import theme from './data/theme.json';
import { dayGanZhi, lunarLabel } from './lunar';
import type { Bookmark, Preferences, Todo } from './types';
import { loadWallpaper, saveWallpaper } from './wallpaperStore';
import { updateSnapshots } from './snapshots';
import { mergeNavigation } from './tabSync';
import { createTodoStore } from './todoStore';

const STORAGE_KEY = 'academic-navigation:v1';
const todoStore = createTodoStore(STORAGE_KEY);
const INTRANET_BASE_CATEGORY_MIGRATION_KEY = `${STORAGE_KEY}:intranet-category-v3`;
const INTRANET_CATEGORY_MIGRATION_KEY = `${STORAGE_KEY}:intranet-category-v4`;
const INTRANET_WIDGETS_MIGRATION_KEY = `${STORAGE_KEY}:intranet-widgets-v1`;
const USTC_SPEEDTEST_MIGRATION_KEY = `${STORAGE_KEY}:ustc-speedtest-v1`;
const WEATHER_CITY_MIGRATION_KEY = `${STORAGE_KEY}:weather-city-hefei-v1`;
const EXTERNAL_CATEGORY_MIGRATION_KEY = `${STORAGE_KEY}:external-category-v1`;
const AI_CATEGORY_MIGRATION_KEY = `${STORAGE_KEY}:ai-category-v1`;
const AI_BOOKMARKS_MIGRATION_KEY = `${STORAGE_KEY}:ai-bookmarks-v1`;
const PRICEAI_BOOKMARK_MIGRATION_KEY = `${STORAGE_KEY}:priceai-bookmark-v1`;
const USTC_SPEEDTEST_ID = 'D30BE3DB-C45D-4908-A093-D0475ED8230A';
const INTRANET_GROUP_ID = 'FE325EEB-09E3-4457-B7C2-052BD7A4A75B';
const EXTERNAL_GROUP_ID = '38B0A0D7-0C8C-40C3-8C16-3D69A69D5EEA';
const CLOUDREVE_BOOKMARK_ID = 'ECE5E210-9B8D-4A08-835A-4864026786B2';
const AI_GROUP_ID = '162BFEC4-0D6A-4B84-ADEB-FA1DBACC579E';
const PRICEAI_BOOKMARK_ID = '3FF8D1EC-39CA-491F-83C7-1B5CB7E6CEEE';
const DEFAULT_BOOKMARK_RENAMES = [
  {
    key: `${STORAGE_KEY}:model-fingerprint-name-v1`,
    bookmarkId: 'C964B0EC-131F-43A8-88A7-8FEEAFEF0798',
    previousName: 'Dubias',
  },
  {
    key: `${STORAGE_KEY}:gpt-image-name-v1`,
    bookmarkId: '7E392C3B-E693-4207-9EAA-739C06FE6BA9',
    previousName: 'ChatGPT2API',
    previousTips: 'ChatGPT2API 接口服务，仅限内网环境访问。',
  },
];
const DEFAULT_BOOKMARK_ADDITIONS = [
  {
    key: `${STORAGE_KEY}:kanju-bookmark-v1`,
    groupId: 'B4E8C7E6-A5EF-4044-9911-8AC8B61ACB02',
    bookmarkId: '57BCD934-5CD4-4587-9939-ADC5C6FCF854',
  },
  {
    key: `${STORAGE_KEY}:ai4s-bookmark-v1`,
    groupId: INTRANET_GROUP_ID,
    bookmarkId: '803C9274-D33A-42BA-832C-D518033325B5',
  },
  {
    key: `${STORAGE_KEY}:ppt-collect-bookmark-v1`,
    groupId: EXTERNAL_GROUP_ID,
    bookmarkId: 'C71D127F-0CEB-47A7-908F-8C2876032671',
  },
  {
    key: `${STORAGE_KEY}:ppt-collect-intranet-bookmark-v1`,
    groupId: INTRANET_GROUP_ID,
    bookmarkId: '5D6545FA-9080-4295-8050-037A8EC799B8',
  },
  {
    key: `${STORAGE_KEY}:osca-ocloud-bookmark-v1`,
    groupId: '1CDE5718-B439-478C-8ADE-B27F86A93867',
    bookmarkId: 'A7D0A298-9E71-44F8-B47A-627104E3FBDE',
  },
];
const INTRANET_BOOKMARK_IDS = new Set([
  'C7BAC1FA-BE5B-41FA-AC99-638788B58844',
  'A0D93CF0-6A9F-4F7F-BCBC-1E63C1A26220',
  '2A84C397-101F-46D6-BF36-40CC6EF65CE2',
  '800C2E25-261D-4184-9AF3-24B1FD01FE21',
  '4AB18DC2-E822-47F1-83E2-B806F829A4F0',
  '7E392C3B-E693-4207-9EAA-739C06FE6BA9',
]);
const NEW_INTRANET_BOOKMARK_IDS = new Set([
  '800C2E25-261D-4184-9AF3-24B1FD01FE21',
  '4AB18DC2-E822-47F1-83E2-B806F829A4F0',
  '7E392C3B-E693-4207-9EAA-739C06FE6BA9',
]);
const PREVIOUS_DEFAULT_CITY = '101010100';
export const DEFAULT_CITY = '101220101';
export const toast = ref('');
export const toastUndo = ref(false);
let toastTimer: ReturnType<typeof setTimeout>;
export function notify(message: string, undoable = false) {
  toast.value = message;
  toastUndo.value = undoable;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = '';
  }, undoable ? 5500 : 3200);
}

export const defaultPreferences: Preferences = {
  background: theme.wallpaper!,
  dim: 0.1,
  blur: 0,
  showSeconds: true,
  showDock: true,
  showNames: true,
  newTab: true,
  gap: 35,
  city: DEFAULT_CITY,
};
export const state = reactive({
  links: [] as Bookmark[],
  dock: [] as Bookmark[],
  trash: [] as Bookmark[],
  todos: [] as Todo[],
  note: '',
  preferences: { ...defaultPreferences },
  timer: { duration: 25, remaining: 1500, endAt: 0, count: 0 },
  engine: 'metaso',
  woodCount: 0,
});

export function safeUrl(value: string, allowInternal = false): boolean {
  if (allowInternal && (value.startsWith('tab://') || value === '/noteApp')) return true;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
function bookmarkUrlKey(url?: string) {
  try {
    return url ? new URL(url).href.replace(/\/$/, '') : undefined;
  } catch {
    return undefined;
  }
}
function validImage(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (value.startsWith('/assets/') ||
      value === '/favicon.svg' ||
      /^data:image\/(png|jpeg|webp|gif);base64,/.test(value) ||
      safeUrl(value))
  );
}
function validateBookmarks(value: unknown): value is Bookmark[] {
  return (
    Array.isArray(value) &&
    value.length <= 5000 &&
    value.every(
      (x) =>
        x &&
        typeof x.id === 'string' &&
        typeof x.name === 'string' &&
        x.name.length <= 300 &&
        (x.aliases === undefined || (typeof x.aliases === 'string' && x.aliases.length <= 120)) &&
        ['icon', 'component', 'pageGroup'].includes(x.type) &&
        Number.isFinite(x.sort) &&
        (!x.url || x.type === 'component' || safeUrl(x.url, true)) &&
        (!x.src || validImage(x.src)) &&
        (!x.size || /^[12]x[124]$/.test(x.size)),
    ) &&
    new Set(value.map((x) => x.id)).size === value.length
  );
}
const WALLPAPER_MARKER = /^idb:wallpaper:\d+$/;
const LEGACY_IMAGE = /^(\/assets\/reference\/[0-9a-f]{16})\.(?:png|jpe?g|ico)$/;
// Older versions stored PNG/JPEG/ICO paths. The files now use the same name with .webp.
function migrateImages(data: { [key: string]: unknown }) {
  for (const list of [data.links, data.dock, data.trash]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item && typeof item.src === 'string')
        item.src = item.src.replace(LEGACY_IMAGE, '$1.webp');
      if (item?.id === AI_GROUP_ID && item.src === '/assets/reference/f8b2ee8a35979086.webp')
        item.src = '/assets/reference/ai-chip.svg';
    }
  }
  const p = data.preferences as { background?: unknown } | undefined;
  if (p && typeof p.background === 'string')
    p.background = p.background.replace(LEGACY_IMAGE, '$1.webp');
}
function parseBackup(raw: string): typeof state {
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object') throw new Error('请选择本导航导出的有效 JSON 备份文件');
  migrateImages(data);
  if (data.version !== 1 || !validateBookmarks(data.links) || !validateBookmarks(data.dock)) {
    throw new Error('请选择本导航导出的有效 JSON 备份文件');
  }
  if (!data.links.some((x: Bookmark) => x.type === 'pageGroup')) throw new Error('备份中缺少分类');
  if (
    !Array.isArray(data.todos) ||
    data.todos.some(
      (x: Todo) =>
        !x || typeof x.id !== 'string' || typeof x.text !== 'string' || typeof x.done !== 'boolean',
    ) ||
    new Set(data.todos.map((x: Todo) => x.id)).size !== data.todos.length
  ) {
    throw new Error('备份中的待办数据不完整');
  }
  const p = data.preferences || {};
  const preferences = { ...defaultPreferences };
  if (
    validImage(p.background) ||
    (typeof p.background === 'string' && WALLPAPER_MARKER.test(p.background)) ||
    ['ocean', 'dusk', 'forest'].includes(p.background)
  )
    preferences.background = p.background;
  for (const key of ['showSeconds', 'showDock', 'showNames', 'newTab'] as const) {
    if (typeof p[key] === 'boolean') preferences[key] = p[key];
  }
  for (const [key, min, max] of [
    ['dim', 0, 0.8],
    ['blur', 0, 20],
    ['gap', 16, 45],
  ] as const) {
    if (typeof p[key] === 'number') preferences[key] = Math.min(max, Math.max(min, p[key]));
  }
  if (typeof p.city === 'string' && /^\d{9}$/.test(p.city)) preferences.city = p.city;
  const timer = data.timer || { duration: 25, remaining: 1500, endAt: 0, count: 0 };
  if (
    !Number.isFinite(timer.duration) ||
    timer.duration < 1 ||
    timer.duration > 180 ||
    !Number.isFinite(timer.remaining) ||
    timer.remaining < 0 ||
    timer.remaining > 10800 ||
    !Number.isFinite(timer.endAt) ||
    timer.endAt < 0 ||
    !Number.isInteger(timer.count) ||
    timer.count < 0
  ) {
    throw new Error('备份中的计时数据无效');
  }
  return {
    links: data.links,
    dock: data.dock,
    todos: data.todos,
    note: typeof data.note === 'string' ? data.note.slice(0, 200000) : '',
    trash: validateBookmarks(data.trash) ? data.trash : [],
    preferences,
    timer: {
      duration: timer.duration,
      remaining: timer.remaining,
      endAt: timer.endAt,
      count: timer.count,
    },
    woodCount: Number.isInteger(data.woodCount) && data.woodCount >= 0 ? data.woodCount : 0,
    engine: ['metaso', 'baidu', 'google', 'bing', 'scholar', 'pubmed'].includes(data.engine)
      ? data.engine : state.engine,
  };
}
function applyBackup(data: ReturnType<typeof parseBackup>) {
  undoStack.value = [];
  toastUndo.value = false;
  Object.assign(state, data);
}
export async function importBackup(raw: string, source: 'file' | 'snapshot', allowWithoutSnapshot = false) {
  const data = parseBackup(raw);
  const previous = serialize();
  if (!await updateSnapshots(previous, true) && !allowWithoutSnapshot) return false;
  if (serialize() !== previous) throw new Error('当前数据已发生变化，请重新确认替换');
  if (source === 'snapshot') data.preferences.background = state.preferences.background;
  data.todos = todoStore.replace(data.todos);
  applyBackup(data);
  return true;
}

function serialize() {
  return JSON.stringify({ version: 1, ...state });
}
function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
/** Backup file contents. An uploaded wallpaper is embedded so the file works on other devices. */
export async function exportJson() {
  const data = JSON.parse(serialize());
  if (WALLPAPER_MARKER.test(data.preferences.background)) {
    const blob = await loadWallpaper().catch(() => null);
    data.preferences.background = blob ? await blobToDataUrl(blob) : defaultPreferences.background;
  }
  return JSON.stringify(data, null, 2);
}
export function isStoredWallpaper(background: string) {
  return WALLPAPER_MARKER.test(background);
}
export async function setCustomWallpaper(blob: Blob) {
  try {
    await saveWallpaper(blob);
    state.preferences.background = `idb:wallpaper:${Date.now()}`;
  } catch {
    state.preferences.background = await blobToDataUrl(blob);
  }
}
/** Moves a wallpaper saved as a data URL by older versions or backups into IndexedDB. */
export async function moveWallpaperToIndexedDb() {
  const background = state.preferences.background;
  if (!background.startsWith('data:image/')) return;
  try {
    const blob = await (await fetch(background)).blob();
    await saveWallpaper(blob);
    if (state.preferences.background === background)
      state.preferences.background = `idb:wallpaper:${Date.now()}`;
  } catch {
    // Keep the data URL when IndexedDB is unavailable, for example in some private windows.
  }
}

let storageTimer: ReturnType<typeof setTimeout> | undefined;
let storageDirty = false;
let lastWritten: string | null = null;
// A browser process can release a Web Lock before its storage change reaches its peers.
// Keep the parent of our last write so a delayed sibling write can be reconciled too.
let lastCommit: { parent: string | null; base: string } | undefined;

function applySyncedState(data: typeof state) {
  // Never infer a deletion from a missing item in a different tab's JSON mirror.
  data.todos = state.todos;
  if (JSON.stringify(data.links) !== JSON.stringify(state.links) ||
      JSON.stringify(data.trash) !== JSON.stringify(state.trash)) {
    // Undoing an old bookmark list could remove edits from another tab.
    applyBackup(data);
  } else {
    Object.assign(state, { ...data, links: state.links, trash: state.trash });
  }
}

async function saveConflict(previous: string) {
  const saved = await updateSnapshots(previous, true);
  notify(saved ? '多页同时修改了同一项，另一版本已存入「数据管理」的自动快照'
    : '多页修改有冲突，快照不可用，请尽快导出备份');
  return saved;
}

async function flushStorage(leaving = false) {
  clearTimeout(storageTimer);
  if (!storageDirty) return;
  try {
    const todos = todoStore.sync(state.todos);
    if (todos !== state.todos && JSON.stringify(todos) !== JSON.stringify(state.todos)) state.todos = todos;
    const saved = localStorage.getItem(STORAGE_KEY);
    const local = serialize();
    let json = local;
    let merged: typeof state | undefined;
    let conflict = false;
    if (saved && lastWritten && saved !== lastWritten) {
      try {
        const result = mergeNavigation(parseBackup(lastWritten), JSON.parse(local), parseBackup(saved));
        merged = result.merged;
        conflict = result.conflict;
      } catch {
        notify('其他页面的数据无法读取，请先导出本页备份');
        return;
      }
      if (conflict) {
        if (leaving) void saveConflict(saved);
        else {
          if (!await saveConflict(saved)) return;
          // Editing or a pagehide write may have continued while IndexedDB was busy.
          if (local !== serialize() || saved !== localStorage.getItem(STORAGE_KEY)) {
            requestSave();
            return;
          }
        }
      }
      // Keep property order stable so a received update doesn't trigger another write.
      json = JSON.stringify({ version: 1, ...state, ...merged });
    }
    if (json !== saved && (saved !== null || json !== lastWritten)) {
      localStorage.setItem(STORAGE_KEY, json);
      const base = saved ?? lastWritten;
      if (base) {
        lastCommit = { parent: saved, base };
        if (!conflict) void updateSnapshots(base);
      }
    }
    if (merged) applySyncedState(merged);
    lastWritten = json;
    storageDirty = false;
  } catch {
    notify('浏览器存储空间不足，请导出备份后清理空间');
  }
}

function requestSave() {
  // Serialize read/merge/write when multiple debounce timers fire together.
  if (navigator.locks) {
    void navigator.locks.request(STORAGE_KEY, () => flushStorage()).catch(() => flushStorage());
  } else void flushStorage();
}

function flushBeforeExit() {
  // A closing document cannot wait for a queued lock or an IndexedDB transaction.
  if (storageDirty) void flushStorage(true);
}
function flushWhenHidden() {
  if (document.visibilityState === 'hidden') flushBeforeExit();
}
function syncFromOtherTab(event?: StorageEvent) {
  if (event && event.storageArea !== localStorage) return;
  if (event && todoStore.invalidate(event.key)) {
    storageDirty = true;
    requestSave();
    return;
  }
  if (event && (event.key !== STORAGE_KEY || !event.newValue)) return;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    if (event?.newValue && lastCommit && event.oldValue === lastCommit.parent && event.newValue !== lastWritten) {
      // Both tabs wrote against the same parent. Our write replaced the other one
      // before we could read it, so the event is the only copy of that edit.
      const { merged, conflict } = mergeNavigation(
        parseBackup(lastCommit.base), JSON.parse(serialize()), parseBackup(event.newValue),
      );
      lastCommit = undefined;
      if (conflict) void saveConflict(event.newValue);
      applySyncedState(merged);
      storageDirty = true;
    } else if (saved === lastWritten) return;
    if (storageDirty) {
      requestSave();
    } else {
      applySyncedState(parseBackup(saved));
      lastCommit = undefined;
      lastWritten = saved;
    }
  } catch {
    // Keep the current state when another tab wrote data we cannot read.
  }
}
let stopPersistence: (() => void) | undefined;
/** Loads saved data, or the default navigation for a new visitor, then starts saving changes. */
export async function initState() {
  let restored = false;
  let intranetMigrationPending = false;
  let intranetMigrationChanged = false;
  let intranetWidgetsMigrationPending = false;
  let intranetWidgetsMigrationChanged = false;
  let ustcSpeedtestMigrationPending = false;
  let ustcSpeedtestMigrationChanged = false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      applyBackup(parseBackup(saved));
      lastWritten = saved;
      restored = true;
    }
  } catch {
    notify('未能读取上次的数据，已载入默认导航');
  }
  if (!restored) {
    const { default: navigation } = await import('./data/navigation.json');
    state.links = structuredClone(navigation.links) as Bookmark[];
    state.dock = structuredClone(navigation.dock) as Bookmark[];
  } else {
    try {
      if (localStorage.getItem(INTRANET_CATEGORY_MIGRATION_KEY) !== 'done') {
        const { default: navigation } = await import('./data/navigation.json');
        const needsBaseMigration =
          localStorage.getItem(INTRANET_BASE_CATEGORY_MIGRATION_KEY) !== 'done';
        const defaultGroup = navigation.links.find(
          (item) => item.type === 'pageGroup' && item.id === INTRANET_GROUP_ID,
        );
        if (defaultGroup) {
          intranetMigrationPending = true;
          let group =
            state.links.find(
              (item) => item.type === 'pageGroup' && item.id === INTRANET_GROUP_ID,
            ) ||
            state.links.find((item) => item.type === 'pageGroup' && item.name === '内网');
          const needsAllBookmarks = needsBaseMigration || !group;
          if (!group) {
            state.links.push({ ...defaultGroup } as Bookmark);
            group = state.links.find(
              (item) => item.type === 'pageGroup' && item.id === INTRANET_GROUP_ID,
            );
            intranetMigrationChanged = true;
          }

          if (group) {
            if (group.name !== '内网' || group.src !== defaultGroup.src) {
              group.name = '内网';
              group.src = defaultGroup.src;
              intranetMigrationChanged = true;
            }
            const defaultBookmarks = navigation.links.filter((item) =>
              needsAllBookmarks
                ? INTRANET_BOOKMARK_IDS.has(item.id)
                : NEW_INTRANET_BOOKMARK_IDS.has(item.id),
            );
            for (const item of defaultBookmarks) {
              const existing = state.links.find((link) => link.id === item.id);
              if (existing) {
                if (
                  existing.pageGroup !== group.id ||
                  existing.pid !== null ||
                  existing.sort !== item.sort
                ) {
                  existing.pageGroup = group.id;
                  existing.pid = null;
                  existing.sort = item.sort;
                  intranetMigrationChanged = true;
                }
              } else {
                state.links.push({ ...item, pageGroup: group.id } as Bookmark);
                intranetMigrationChanged = true;
              }
            }
          }
        }
      }
    } catch {
      // Keep restored navigation intact if the category migration cannot be read.
    }
  }
  try {
    if (localStorage.getItem(INTRANET_WIDGETS_MIGRATION_KEY) !== 'done') {
      const { default: navigation } = await import('./data/navigation.json');
      const group =
        state.links.find((item) => item.type === 'pageGroup' && item.id === INTRANET_GROUP_ID) ||
        state.links.find((item) => item.type === 'pageGroup' && item.name === '内网');
      if (group) {
        intranetWidgetsMigrationPending = true;
        const widgets = navigation.links.filter(
          (item) =>
            item.type === 'component' &&
            ['recentOpened', 'intranetStatus'].includes(item.name_en || ''),
        );
        for (const widget of widgets) {
          const inLinks = state.links.some((item) => item.id === widget.id);
          const inTrash = state.trash.some((item) => item.id === widget.id);
          if (inLinks || inTrash) continue;
          state.links.push({ ...widget, pageGroup: group.id, pid: null } as Bookmark);
          intranetWidgetsMigrationChanged = true;
        }
      }
    }
  } catch {
    // A later load can retry the idempotent widget migration.
  }
  try {
    if (localStorage.getItem(USTC_SPEEDTEST_MIGRATION_KEY) !== 'done') {
      const { default: navigation } = await import('./data/navigation.json');
      const replacement = navigation.links.find((item) => item.id === USTC_SPEEDTEST_ID);
      if (replacement) {
        ustcSpeedtestMigrationPending = true;
        const existing = state.links.find((item) => item.id === USTC_SPEEDTEST_ID);
        const trashedIndex = state.trash.findIndex((item) => item.id === USTC_SPEEDTEST_ID);
        if (trashedIndex >= 0) {
          state.trash.splice(trashedIndex, 1);
          ustcSpeedtestMigrationChanged = true;
        }
        if (existing) {
          const original = JSON.stringify(existing);
          Object.assign(existing, replacement);
          if (JSON.stringify(existing) !== original) ustcSpeedtestMigrationChanged = true;
        } else {
          state.links.push({ ...replacement } as Bookmark);
          ustcSpeedtestMigrationChanged = true;
        }
      }
    }
  } catch {
    // A later load can retry this idempotent replacement.
  }
  try {
    if (localStorage.getItem(WEATHER_CITY_MIGRATION_KEY) !== 'done') {
      if (state.preferences.city === PREVIOUS_DEFAULT_CITY) {
        state.preferences.city = DEFAULT_CITY;
        storageDirty = true;
        flushStorage();
      }
      if (!storageDirty) localStorage.setItem(WEATHER_CITY_MIGRATION_KEY, 'done');
    }
  } catch {
    // A later load can retry the migration if browser storage is unavailable.
  }
  try {
    if (localStorage.getItem(EXTERNAL_CATEGORY_MIGRATION_KEY) !== 'done') {
      if (restored) {
        const { default: navigation } = await import('./data/navigation.json');
        const defaults = navigation.links as Bookmark[];
        const defaultGroup = defaults.find((item) => item.id === EXTERNAL_GROUP_ID);
        const bookmark = defaults.find((item) => item.id === CLOUDREVE_BOOKMARK_ID);
        if (defaultGroup && bookmark?.url) {
          const existingGroup =
            groups.value.find((item) => item.id === EXTERNAL_GROUP_ID) ??
            groups.value.find((item) => item.name === defaultGroup.name);
          const group = existingGroup ?? {
            ...defaultGroup,
            sort: (groups.value.at(-1)?.sort ?? -1) + 1,
          };
          if (!existingGroup) {
            state.links.push(group);
            storageDirty = true;
          }
          const url = bookmark.url.replace(/\/$/, '');
          const exists = [...state.links, ...state.trash].some(
            (item) =>
              item.id === bookmark.id ||
              (item.pageGroup === group.id && item.url?.replace(/\/$/, '') === url),
          );
          if (!exists) {
            state.links.push({ ...bookmark, pageGroup: group.id });
            storageDirty = true;
          }
          flushStorage();
        }
      }
      if (!storageDirty) localStorage.setItem(EXTERNAL_CATEGORY_MIGRATION_KEY, 'done');
    }
  } catch {
    // A later load can retry without replacing any saved categories or bookmarks.
  }
  try {
    const needsCategory = localStorage.getItem(AI_CATEGORY_MIGRATION_KEY) !== 'done';
    const needsBookmarks = localStorage.getItem(AI_BOOKMARKS_MIGRATION_KEY) !== 'done';
    const needsPriceAi = localStorage.getItem(PRICEAI_BOOKMARK_MIGRATION_KEY) !== 'done';
    if (needsCategory || needsBookmarks || needsPriceAi) {
      if (restored) {
        const { default: navigation } = await import('./data/navigation.json');
        const defaults = navigation.links as Bookmark[];
        const defaultGroup = defaults.find((item) => item.id === AI_GROUP_ID);
        if (defaultGroup) {
          const orderedGroups = groups.value;
          const existingGroup =
            orderedGroups.find((group) => group.id === AI_GROUP_ID) ??
            orderedGroups.find((group) => group.name.trim().toLowerCase() === 'ai');
          const aiGroup = existingGroup ?? { ...defaultGroup };
          if (
            !existingGroup ||
            (needsCategory && orderedGroups[defaultGroup.sort]?.id !== aiGroup.id)
          ) {
            const newOrder = orderedGroups.filter((group) => group.id !== existingGroup?.id);
            newOrder.splice(defaultGroup.sort, 0, aiGroup);
            newOrder.forEach((group, index) => {
              group.sort = index;
            });
            if (!existingGroup) state.links.push(aiGroup);
            storageDirty = true;
          }
          if (needsBookmarks || needsPriceAi) {
            const current = state.links.filter((item) => item.pageGroup === aiGroup.id && !item.pid);
            const saved = [...state.links, ...state.trash];
            let sort = Math.max(-1, ...current.map((item) => item.sort)) + 1;
            for (const bookmark of defaults) {
              if (bookmark.type !== 'icon' || bookmark.pageGroup !== AI_GROUP_ID || !bookmark.url)
                continue;
              const needsBookmark = bookmark.id === PRICEAI_BOOKMARK_ID ? needsPriceAi : needsBookmarks;
              if (!needsBookmark) continue;
              const url = bookmark.url.replace(/\/$/, '');
              const exists = saved.some(
                (item) =>
                  item.id === bookmark.id ||
                  (item.pageGroup === aiGroup.id && item.url?.replace(/\/$/, '') === url),
              );
              if (exists) continue;
              state.links.push({ ...bookmark, pageGroup: aiGroup.id, sort });
              sort += 1;
              storageDirty = true;
            }
          }
          flushStorage();
        }
      }
      if (!storageDirty) {
        if (needsCategory) localStorage.setItem(AI_CATEGORY_MIGRATION_KEY, 'done');
        if (needsBookmarks) localStorage.setItem(AI_BOOKMARKS_MIGRATION_KEY, 'done');
        if (needsPriceAi) localStorage.setItem(PRICEAI_BOOKMARK_MIGRATION_KEY, 'done');
      }
    }
  } catch {
    // A later load can retry the AI navigation migration if browser storage is unavailable.
  }
  try {
    const pendingRenames = DEFAULT_BOOKMARK_RENAMES.filter(
      ({ key }) => localStorage.getItem(key) !== 'done',
    );
    if (restored && pendingRenames.length) {
      const { default: navigation } = await import('./data/navigation.json');
      const defaults = navigation.links as Bookmark[];
      const saved = [...state.links, ...state.trash];
      for (const { bookmarkId, previousName, previousTips } of pendingRenames) {
        const replacement = defaults.find((item) => item.id === bookmarkId);
        const url = bookmarkUrlKey(replacement?.url);
        if (!replacement || !url) continue;
        const bookmark = saved.find(
          (item) =>
            item.id === bookmarkId &&
            item.name === previousName &&
            bookmarkUrlKey(item.url) === url,
        );
        if (!bookmark) continue;
        bookmark.name = replacement.name;
        if (previousTips && bookmark.tips === previousTips) bookmark.tips = replacement.tips;
        storageDirty = true;
      }
      flushStorage();
    }
    if (!storageDirty) {
      for (const { key } of pendingRenames) localStorage.setItem(key, 'done');
    }
  } catch {
    // A later load can retry the bookmark rename if browser storage is unavailable.
  }
  try {
    const pendingAdditions = DEFAULT_BOOKMARK_ADDITIONS.filter(
      ({ key }) => localStorage.getItem(key) !== 'done',
    );
    if (restored && pendingAdditions.length) {
      const { default: navigation } = await import('./data/navigation.json');
      const defaults = navigation.links as Bookmark[];
      for (const { groupId, bookmarkId } of pendingAdditions) {
        const defaultGroup = defaults.find((item) => item.id === groupId);
        const bookmark = defaults.find((item) => item.id === bookmarkId);
        const url = bookmarkUrlKey(bookmark?.url);
        if (!defaultGroup || !bookmark || !url) continue;
        const existingGroup =
          groups.value.find((group) => group.id === groupId) ??
          groups.value.find((group) => group.name === defaultGroup.name);
        const group = existingGroup ?? { ...defaultGroup };
        const defaultFolder = bookmark.pid
          ? defaults.find((item) => item.id === bookmark.pid)
          : undefined;
        const existingFolder = bookmark.pid
          ? state.links.find((item) => item.id === bookmark.pid) ??
            (defaultFolder
              ? state.links.find(
                  (item) =>
                    item.component === 'iconGroup' &&
                    item.pageGroup === group.id &&
                    item.name === defaultFolder.name,
                )
              : undefined)
          : undefined;
        const targetGroupId = existingFolder?.pageGroup || group.id;
        const targetPid = existingFolder ? existingFolder.id : null;
        const exists = [...state.links, ...state.trash].some(
          (item) =>
            item.id === bookmark.id ||
            (item.pageGroup === targetGroupId && bookmarkUrlKey(item.url) === url),
        );
        if (exists) continue;
        const siblings = targetPid
          ? state.links.filter((item) => item.pid === targetPid)
          : state.links.filter((item) => item.pageGroup === targetGroupId && !item.pid);
        const sort = Math.max(-1, ...siblings.map((item) => item.sort)) + 1;
        if (!existingGroup && targetGroupId === group.id) state.links.push(group);
        state.links.push({ ...bookmark, pageGroup: targetGroupId, pid: targetPid, sort });
        storageDirty = true;
      }
      flushStorage();
    }
    if (!storageDirty) {
      for (const { key } of pendingAdditions) localStorage.setItem(key, 'done');
    }
  } catch {
    // A later load can retry the bookmark addition if browser storage is unavailable.
  }
  lastWritten ??= serialize();
  try {
    const todos = todoStore.init(state.todos);
    if (JSON.stringify(todos) !== JSON.stringify(state.todos)) {
      state.todos = todos;
      storageDirty = true;
      void flushStorage();
    }
  } catch {
    notify('未能读取独立待办记录，已保留导航中的待办列表');
  }
  stopPersistence = watch(
    state,
    () => {
      storageDirty = true;
      clearTimeout(storageTimer);
      storageTimer = setTimeout(requestSave, 200);
    },
    { deep: true },
  );
  if (intranetMigrationPending) {
    if (intranetMigrationChanged) {
      storageDirty = true;
      flushStorage();
    }
    if (!storageDirty) {
      try {
        localStorage.setItem(INTRANET_BASE_CATEGORY_MIGRATION_KEY, 'done');
        localStorage.setItem(INTRANET_CATEGORY_MIGRATION_KEY, 'done');
      } catch {
        // Retrying the idempotent migration on the next load is safe.
      }
    }
  }
  if (intranetWidgetsMigrationPending) {
    if (intranetWidgetsMigrationChanged) {
      storageDirty = true;
      flushStorage();
    }
    if (!storageDirty) {
      try {
        localStorage.setItem(INTRANET_WIDGETS_MIGRATION_KEY, 'done');
      } catch {
        // The idempotent migration can be retried on the next load.
      }
    }
  }
  if (ustcSpeedtestMigrationPending) {
    if (ustcSpeedtestMigrationChanged) {
      storageDirty = true;
      flushStorage();
    }
    if (!storageDirty) {
      try {
        localStorage.setItem(USTC_SPEEDTEST_MIGRATION_KEY, 'done');
      } catch {
        // The idempotent migration can be retried on the next load.
      }
    }
  }
  window.addEventListener('storage', syncFromOtherTab);
  window.addEventListener('pagehide', flushBeforeExit);
  // Initial navigation and migrations may have awaited imports before we subscribed.
  syncFromOtherTab();
  document.addEventListener('visibilitychange', flushWhenHidden);
  void moveWallpaperToIndexedDb();
}

export const groups = computed(() =>
  state.links.filter((x) => x.type === 'pageGroup').sort((a, b) => a.sort - b.sort),
);
export function childrenOf(id: string) {
  return state.links.filter((x) => x.pid === id).sort((a, b) => a.sort - b.sort);
}
const undoStack = ref<string[]>([]);
export const canUndo = computed(() => undoStack.value.length > 0);
export function rememberBookmarks() {
  undoStack.value.push(JSON.stringify({ links: state.links, trash: state.trash }));
  if (undoStack.value.length > 10) undoStack.value.shift();
}
export function undoBookmarks() {
  const previous = undoStack.value.pop();
  if (!previous) return;
  Object.assign(state, JSON.parse(previous));
  notify('已撤销上一步');
}
export function removeBookmark(item: Bookmark) {
  rememberBookmarks();
  const ids = new Set([item.id]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const x of state.links) {
      if (x.pid && ids.has(x.pid) && !ids.has(x.id)) {
        ids.add(x.id);
        expanded = true;
      }
    }
  }
  state.trash.push(...state.links.filter((x) => ids.has(x.id)));
  state.links = state.links.filter((x) => !ids.has(x.id));
  notify('已移到回收站', true);
}
export function restoreBookmark(item: Bookmark) {
  rememberBookmarks();
  // Restore the folder containing a child when necessary, then its whole subtree.
  let root = item;
  const seen = new Set<string>();
  while (root.pid && !seen.has(root.id)) {
    seen.add(root.id);
    const parent = state.trash.find((x) => x.id === root.pid);
    if (!parent) break;
    root = parent;
  }
  const ids = new Set([root.id]);
  for (let i = 0; i < state.trash.length; i++) {
    for (const x of state.trash) if (x.pid && ids.has(x.pid)) ids.add(x.id);
  }
  state.links.push(...state.trash.filter((x) => ids.has(x.id)));
  state.trash = state.trash.filter((x) => !ids.has(x.id));
  notify('已恢复书签', true);
}
export function openLink(url: string) {
  if (!safeUrl(url)) {
    notify('这个地址暂时无法打开');
    return;
  }
  if (state.preferences.newTab) window.open(url, '_blank', 'noopener,noreferrer');
  else window.location.assign(url);
}

export const now = ref(new Date());
// Changes once a day, so date labels are not recalculated on every clock tick.
export const todayKey = computed(() => {
  const d = now.value;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
});
export const lunarToday = computed(() => {
  const key = todayKey.value;
  const [y, m, d] = [Math.floor(key / 10000), Math.floor(key / 100) % 100, key % 100];
  return { label: lunarLabel(y, m, d), ganZhi: dayGanZhi(y, m, d) };
});
// The running timer is derived from endAt, so the clock tick does not change saved state.
export const timerRemaining = computed(() =>
  state.timer.endAt
    ? Math.max(0, Math.ceil((state.timer.endAt - now.value.getTime()) / 1000))
    : state.timer.remaining,
);
function completeTimer() {
  state.timer.endAt = 0;
  state.timer.remaining = state.timer.duration * 60;
  state.timer.count++;
  notify('完成一个番茄钟，休息一下吧！');
}
const clockInterval = setInterval(() => {
  now.value = new Date();
  if (state.timer.endAt && state.timer.endAt <= now.value.getTime()) completeTimer();
}, 1000);
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    flushBeforeExit();
    stopPersistence?.();
    clearInterval(clockInterval);
    window.removeEventListener('storage', syncFromOtherTab);
    window.removeEventListener('pagehide', flushBeforeExit);
    document.removeEventListener('visibilitychange', flushWhenHidden);
  });
}
export const timerLabel = computed(
  () =>
    `${Math.floor(timerRemaining.value / 60)
      .toString()
      .padStart(2, '0')}:${(timerRemaining.value % 60).toString().padStart(2, '0')}`,
);
export function toggleTimer() {
  now.value = new Date();
  if (state.timer.endAt) {
    if (state.timer.endAt <= now.value.getTime()) return completeTimer();
    state.timer.remaining = timerRemaining.value;
    state.timer.endAt = 0;
  } else {
    if (!state.timer.remaining) state.timer.remaining = state.timer.duration * 60;
    state.timer.endAt = now.value.getTime() + state.timer.remaining * 1000;
  }
}
export function resetTimer() {
  state.timer.endAt = 0;
  state.timer.remaining = state.timer.duration * 60;
}
