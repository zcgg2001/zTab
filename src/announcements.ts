import { computed, reactive, ref } from 'vue';
import { now, safeUrl } from './state';

export type AnnouncementCategory = 'new_site' | 'update' | 'tip' | 'maintenance';
export type AnnouncementSurface = 'inbox' | 'banner';

export type AnnouncementAction =
  | {
      type: 'bookmark';
      label?: string;
      bannerLabel?: string;
      bookmarkId: string;
      groupId?: string;
      fallbackUrl?: string;
      fallbackName?: string;
    }
  | {
      type: 'group';
      label?: string;
      bannerLabel?: string;
      groupId: string;
    }
  | {
      type: 'search';
      label?: string;
      bannerLabel?: string;
    }
  | {
      type: 'url';
      label?: string;
      bannerLabel?: string;
      url: string;
    }
  | {
      type: 'details';
      label?: string;
      bannerLabel?: string;
    };

export interface Announcement {
  id: string;
  category: AnnouncementCategory;
  title: string;
  summary: string;
  bannerText?: string;
  impact?: string;
  recoveryTime?: string;
  startsAt: string;
  expiresAt: string;
  startsAtMs: number;
  expiresAtMs: number;
  surfaces: AnnouncementSurface[];
  priority: number;
  pinned?: boolean;
  action?: AnnouncementAction;
}

export interface ParsedAnnouncementsPayload {
  version: 1;
  updatedAt: string;
  items: Announcement[];
}

export interface AnnouncementReadState {
  version: 1;
  initialized: boolean;
  readIds: string[];
  dismissedBannerIds: string[];
}

export const ANNOUNCEMENT_STORAGE_KEY = 'ztab:announcements:v1';
export const ANNOUNCEMENT_DATA_URL = '/data/announcements.json';

const MAX_STORED_IDS = 200;
const FIRST_VISIT_BATCH_WINDOW_MS = 48 * 60 * 60 * 1000;
const FIRST_VISIT_MAX_NON_BANNER_UNREAD = 3;
const FETCH_TIMEOUT_MS = 5000;
const COALESCE_INTERVAL_MS = 15_000;
const BACKGROUND_REFRESH_MS = 30 * 60 * 1000;

const VALID_CATEGORIES = new Set<AnnouncementCategory>([
  'new_site',
  'update',
  'tip',
  'maintenance',
]);
const VALID_SURFACES = new Set<AnnouncementSurface>(['inbox', 'banner']);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const ISO_WITH_TZ_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  new_site: '新增网址',
  update: '站点更新',
  tip: '使用技巧',
  maintenance: '维护通知',
};

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.replace(CONTROL_CHAR_PATTERN, '').trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
}

function parseTimestamp(value: unknown): number {
  if (typeof value !== 'string' || !ISO_WITH_TZ_PATTERN.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : NaN;
}

function parseAction(raw: unknown): AnnouncementAction | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const data = raw as Record<string, unknown>;
  const label = cleanText(data.label, 40);
  const bannerLabel = cleanText(data.bannerLabel, 24);

  switch (data.type) {
    case 'bookmark': {
      const bookmarkId = cleanText(data.bookmarkId, 80);
      if (!bookmarkId) return undefined;
      const groupId = cleanText(data.groupId, 80);
      const fallbackUrlRaw = typeof data.fallbackUrl === 'string' ? data.fallbackUrl.trim() : '';
      const fallbackUrl = fallbackUrlRaw && safeUrl(fallbackUrlRaw) ? fallbackUrlRaw : undefined;
      const fallbackName = cleanText(data.fallbackName, 60);
      return {
        type: 'bookmark',
        ...(label ? { label } : {}),
        ...(bannerLabel ? { bannerLabel } : {}),
        bookmarkId,
        ...(groupId ? { groupId } : {}),
        ...(fallbackUrl ? { fallbackUrl } : {}),
        ...(fallbackName ? { fallbackName } : {}),
      };
    }
    case 'group': {
      const groupId = cleanText(data.groupId, 80);
      if (!groupId) return undefined;
      return {
        type: 'group',
        ...(label ? { label } : {}),
        ...(bannerLabel ? { bannerLabel } : {}),
        groupId,
      };
    }
    case 'search':
      return {
        type: 'search',
        ...(label ? { label } : {}),
        ...(bannerLabel ? { bannerLabel } : {}),
      };
    case 'url': {
      const url = typeof data.url === 'string' ? data.url.trim() : '';
      if (!url || !safeUrl(url)) return undefined;
      return {
        type: 'url',
        ...(label ? { label } : {}),
        ...(bannerLabel ? { bannerLabel } : {}),
        url,
      };
    }
    case 'details':
      return {
        type: 'details',
        ...(label ? { label } : {}),
        ...(bannerLabel ? { bannerLabel } : {}),
      };
    default:
      return undefined;
  }
}

/** Validates and normalizes /data/announcements.json payloads. Returns null for corrupted files. */
export function parseAnnouncementsPayload(raw: unknown): ParsedAnnouncementsPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const root = raw as Record<string, unknown>;
  if (root.version !== 1 || !Array.isArray(root.items)) return null;
  const updatedAt =
    typeof root.updatedAt === 'string' && Number.isFinite(parseTimestamp(root.updatedAt))
      ? root.updatedAt
      : '';

  const seenIds = new Set<string>();
  const items: Announcement[] = [];

  for (const entry of root.items.slice(0, 100)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || !ID_PATTERN.test(id) || seenIds.has(id)) continue;

    const category = item.category as AnnouncementCategory;
    if (!VALID_CATEGORIES.has(category)) continue;

    const title = cleanText(item.title, 80);
    const summary = cleanText(item.summary, 280);
    if (!title || !summary) continue;

    const startsAtMs = parseTimestamp(item.startsAt);
    const expiresAtMs = parseTimestamp(item.expiresAt);
    if (!Number.isFinite(startsAtMs) || !Number.isFinite(expiresAtMs) || expiresAtMs <= startsAtMs)
      continue;

    if (!Array.isArray(item.surfaces)) continue;
    const surfaces = [...new Set(item.surfaces)].filter((s): s is AnnouncementSurface =>
      VALID_SURFACES.has(s as AnnouncementSurface),
    );
    if (!surfaces.length) continue;

    const priority =
      typeof item.priority === 'number' && Number.isFinite(item.priority)
        ? Math.max(-1000, Math.min(1000, Math.trunc(item.priority)))
        : 0;
    const pinned = item.pinned === true;

    const bannerText = cleanText(item.bannerText, 90);
    const impact = cleanText(item.impact, 200);
    const recoveryTime = cleanText(item.recoveryTime, 120);
    const action = parseAction(item.action);

    seenIds.add(id);
    items.push({
      id,
      category,
      title,
      summary,
      ...(bannerText ? { bannerText } : {}),
      ...(impact ? { impact } : {}),
      ...(recoveryTime ? { recoveryTime } : {}),
      startsAt: item.startsAt as string,
      expiresAt: item.expiresAt as string,
      startsAtMs,
      expiresAtMs,
      surfaces,
      priority,
      ...(pinned ? { pinned: true } : {}),
      ...(action ? { action } : {}),
    });
  }

  return { version: 1, updatedAt, items };
}

export function selectActiveAnnouncements(items: Announcement[], nowMs: number): Announcement[] {
  return items
    .filter((item) => item.startsAtMs <= nowMs && nowMs < item.expiresAtMs)
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      if (a.pinned && b.pinned) return b.priority - a.priority || b.startsAtMs - a.startsAtMs;
      return b.startsAtMs - a.startsAtMs || b.priority - a.priority;
    });
}

export function selectTopBanner(
  activeItems: Announcement[],
  readIds: ReadonlySet<string>,
  dismissedBannerIds: ReadonlySet<string>,
): Announcement | null {
  const candidates = activeItems
    .filter(
      (item) =>
        item.surfaces.includes('banner') &&
        !dismissedBannerIds.has(item.id) &&
        !readIds.has(item.id),
    )
    .sort((a, b) => b.priority - a.priority || b.startsAtMs - a.startsAtMs);
  return candidates[0] ?? null;
}

/**
 * On a brand-new browser, only the newest batch of active announcements gets unread markers.
 * Older valid notices are pre-marked read so they remain browseable under "全部" without noise.
 */
export function computeFirstVisitReadIds(activeItems: Announcement[]): string[] {
  if (!activeItems.length) return [];
  const newestStartsAt = Math.max(...activeItems.map((item) => item.startsAtMs));
  const ordered = [...activeItems].sort(
    (a, b) => b.startsAtMs - a.startsAtMs || b.priority - a.priority,
  );
  const keepUnread = new Set<string>();
  let nonBannerKept = 0;

  for (const item of ordered) {
    if (item.surfaces.includes('banner') || item.pinned) {
      keepUnread.add(item.id);
      continue;
    }
    const withinBatch = newestStartsAt - item.startsAtMs <= FIRST_VISIT_BATCH_WINDOW_MS;
    if (withinBatch && nonBannerKept < FIRST_VISIT_MAX_NON_BANNER_UNREAD) {
      keepUnread.add(item.id);
      nonBannerKept += 1;
    }
  }

  return ordered.filter((item) => !keepUnread.has(item.id)).map((item) => item.id);
}

const shanghaiDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function formatAnnouncementDate(iso: string, referenceDate = now.value): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const parts = Object.fromEntries(
    shanghaiDateFormatter.formatToParts(parsed).map((part) => [part.type, part.value]),
  );
  const refParts = Object.fromEntries(
    shanghaiDateFormatter.formatToParts(referenceDate).map((part) => [part.type, part.value]),
  );
  if (!parts.month || !parts.day) return '';
  if (parts.year && refParts.year && parts.year !== refParts.year) {
    return `${parts.year} 年 ${parts.month} 月 ${parts.day} 日`;
  }
  return `${parts.month} 月 ${parts.day} 日`;
}

function emptyReadState(): AnnouncementReadState {
  return {
    version: 1,
    initialized: false,
    readIds: [],
    dismissedBannerIds: [],
  };
}

function parseReadState(raw: string | null): AnnouncementReadState {
  if (!raw) return emptyReadState();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return emptyReadState();
    const readIds: string[] = Array.isArray(parsed.readIds)
      ? [
          ...new Set<string>(
            parsed.readIds.filter(
              (id: unknown): id is string => typeof id === 'string' && ID_PATTERN.test(id),
            ),
          ),
        ].slice(-MAX_STORED_IDS)
      : [];
    const dismissedBannerIds: string[] = Array.isArray(parsed.dismissedBannerIds)
      ? [
          ...new Set<string>(
            parsed.dismissedBannerIds.filter(
              (id: unknown): id is string => typeof id === 'string' && ID_PATTERN.test(id),
            ),
          ),
        ].slice(-MAX_STORED_IDS)
      : [];
    return {
      version: 1,
      initialized: Boolean(parsed.initialized),
      readIds,
      dismissedBannerIds,
    };
  } catch {
    return emptyReadState();
  }
}

export const allAnnouncements = ref<Announcement[]>([]);
export const announcementsUpdatedAt = ref('');
export const announcementsLoaded = ref(false);
export const announcementsFailed = ref(false);
export const announcementsLoading = ref(false);

const readState = reactive<AnnouncementReadState>(emptyReadState());
let lastSerializedReadState: string | null = null;
let inflightRequest: Promise<boolean> | null = null;
let lastOnlineSuccessAt = 0;

function appendUniqueId(list: string[], id: string): boolean {
  if (list.includes(id)) return false;
  list.push(id);
  if (list.length > MAX_STORED_IDS) list.splice(0, list.length - MAX_STORED_IDS);
  return true;
}

function persistReadState() {
  const serialized = JSON.stringify({
    version: 1,
    initialized: readState.initialized,
    readIds: readState.readIds,
    dismissedBannerIds: readState.dismissedBannerIds,
  });
  if (serialized === lastSerializedReadState) return;
  try {
    localStorage.setItem(ANNOUNCEMENT_STORAGE_KEY, serialized);
    lastSerializedReadState = serialized;
  } catch {
    // Keep working in memory when storage is unavailable (e.g. private browsing).
  }
}

function applyReadState(next: AnnouncementReadState) {
  readState.initialized = next.initialized;
  readState.readIds.splice(0, readState.readIds.length, ...next.readIds);
  readState.dismissedBannerIds.splice(
    0,
    readState.dismissedBannerIds.length,
    ...next.dismissedBannerIds,
  );
}

function loadReadStateFromStorage() {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENT_STORAGE_KEY);
    lastSerializedReadState = raw;
    applyReadState(parseReadState(raw));
  } catch {
    applyReadState(emptyReadState());
  }
}

function seedFirstVisitIfNeeded() {
  if (readState.initialized || !announcementsLoaded.value) return;
  const preReadIds = computeFirstVisitReadIds(activeAnnouncements.value);
  for (const id of preReadIds) appendUniqueId(readState.readIds, id);
  readState.initialized = true;
  persistReadState();
}

function syncReadStateFromOtherTab(event: StorageEvent) {
  if (event.storageArea !== localStorage || event.key !== ANNOUNCEMENT_STORAGE_KEY) return;
  if (event.newValue === lastSerializedReadState) return;
  lastSerializedReadState = event.newValue;
  applyReadState(parseReadState(event.newValue));
  if (!readState.initialized && announcementsLoaded.value) seedFirstVisitIfNeeded();
}

const readIdSet = computed(() => new Set(readState.readIds));
const dismissedBannerIdSet = computed(() => new Set(readState.dismissedBannerIds));

export const activeAnnouncements = computed(() =>
  selectActiveAnnouncements(allAnnouncements.value, now.value.getTime()),
);

export const inboxAnnouncements = computed(() =>
  activeAnnouncements.value.filter((item) => item.surfaces.includes('inbox')),
);

export const unreadInboxAnnouncements = computed(() =>
  inboxAnnouncements.value.filter((item) => !readIdSet.value.has(item.id)),
);

export const unreadCount = computed(() => unreadInboxAnnouncements.value.length);

export const activeBanner = computed(() =>
  selectTopBanner(activeAnnouncements.value, readIdSet.value, dismissedBannerIdSet.value),
);

export function isAnnouncementUnread(id: string): boolean {
  return !readIdSet.value.has(id);
}

export function markAnnouncementRead(id: string) {
  const changedRead = appendUniqueId(readState.readIds, id);
  const changedBanner = appendUniqueId(readState.dismissedBannerIds, id);
  if (!readState.initialized) readState.initialized = true;
  if (changedRead || changedBanner) persistReadState();
}

export function dismissAnnouncementBanner(id: string) {
  markAnnouncementRead(id);
}

export function markAllAnnouncementsRead() {
  let changed = false;
  for (const item of activeAnnouncements.value) {
    if (appendUniqueId(readState.readIds, item.id)) changed = true;
    if (appendUniqueId(readState.dismissedBannerIds, item.id)) changed = true;
  }
  if (!readState.initialized) {
    readState.initialized = true;
    changed = true;
  }
  if (changed) persistReadState();
}

export function refreshAnnouncements(options: { force?: boolean } = {}): Promise<boolean> {
  now.value = new Date();
  if (inflightRequest) return inflightRequest;
  if (
    !options.force &&
    lastOnlineSuccessAt > 0 &&
    Date.now() - lastOnlineSuccessAt < COALESCE_INTERVAL_MS
  ) {
    return Promise.resolve(true);
  }

  const run = async (): Promise<boolean> => {
    const startedOnline = navigator.onLine;
    announcementsLoading.value = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(ANNOUNCEMENT_DATA_URL, {
        cache: 'no-cache',
        signal: controller.signal,
      });
      if (!response.ok) {
        announcementsFailed.value = !announcementsLoaded.value;
        return false;
      }
      let raw: unknown;
      try {
        raw = await response.json();
      } catch {
        announcementsFailed.value = !announcementsLoaded.value;
        return false;
      }
      const parsed = parseAnnouncementsPayload(raw);
      if (!parsed) {
        announcementsFailed.value = !announcementsLoaded.value;
        return false;
      }
      allAnnouncements.value = parsed.items;
      announcementsUpdatedAt.value = parsed.updatedAt;
      announcementsLoaded.value = true;
      announcementsFailed.value = false;
      if (startedOnline && navigator.onLine) lastOnlineSuccessAt = Date.now();
      seedFirstVisitIfNeeded();
      return true;
    } catch {
      announcementsFailed.value = !announcementsLoaded.value;
      return false;
    } finally {
      clearTimeout(timeoutId);
      announcementsLoading.value = false;
      inflightRequest = null;
    }
  };

  inflightRequest = run();
  return inflightRequest;
}

export function startAnnouncements(): () => void {
  loadReadStateFromStorage();
  // Always request once on mount so PWA Service Worker can serve cached valid notices offline.
  void refreshAnnouncements({ force: true });

  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    now.value = new Date();
    if (navigator.onLine) void refreshAnnouncements();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    now.value = new Date();
    if (navigator.onLine) void refreshAnnouncements();
  };
  const onOnline = () => {
    now.value = new Date();
    void refreshAnnouncements();
  };
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void refreshAnnouncements();
    }
  }, BACKGROUND_REFRESH_MS);

  window.addEventListener('storage', syncReadStateFromOtherTab);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('online', onOnline);

  return () => {
    clearInterval(timer);
    window.removeEventListener('storage', syncReadStateFromOtherTab);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', onOnline);
  };
}
