<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Search,
  ChevronDown,
  X,
  Plus,
  Settings,
  UserCircle,
  Leaf,
  Globe2,
  Pencil,
  Trash2,
  FolderPlus,
  Image,
  Check,
  ExternalLink,
  GripVertical,
  ArrowLeft,
  ArrowRight,
  CornerDownLeft,
  Folder,
  LayoutGrid,
  Wrench,
  Sparkles,
  RotateCcw,
  Ellipsis,
} from 'lucide-vue-next';
import {
  state,
  groups,
  childrenOf,
  now,
  toast,
  toastUndo,
  canUndo,
  undoBookmarks,
  rememberBookmarks,
  notify,
  openLink,
  safeUrl,
  removeBookmark,
  restoreBookmark,
  lunarToday,
  isStoredWallpaper,
} from './state';
import { cityWeather, startLiveData } from './live';
import { aiDraft } from './ai';
import { findResults, highlightParts, type SearchResult } from './search';
import { dropBookmark, dropMode, placeBookmark, reorder, siblings, type DropMode } from './bookmarks';
import {
  activeBanner,
  dismissAnnouncementBanner,
  markAnnouncementRead,
  startAnnouncements,
  type Announcement,
} from './announcements';
import { usePageUpdates } from './pageUpdates';
import { loadWallpaper } from './wallpaperStore';
import type { Bookmark } from './types';
import theme from './data/theme.json';
import NavTile from './components/NavTile.vue';
import IntranetCard from './components/IntranetCard.vue';
import AiShortcuts from './components/AiShortcuts.vue';
import DailyVisits from './components/DailyVisits.vue';
import OnlineVisitors from './components/OnlineVisitors.vue';
import Modal from './components/Modal.vue';
import AnnouncementBanner from './components/AnnouncementBanner.vue';
import NotificationCenter from './components/NotificationCenter.vue';
import { recordRecent } from './widgets/recentOpened';
const SettingsPanel = defineAsyncComponent(() => import('./components/SettingsPanel.vue'));
const UtilityPanel = defineAsyncComponent(() => import('./components/UtilityPanel.vue'));

const activeGroup = ref(groups.value[0]?.id ?? '');
const intranetGroupId = 'FE325EEB-09E3-4457-B7C2-052BD7A4A75B';
// Another tab or an imported backup can remove the current category.
watch(groups, (list) => {
  if (!list.some((x) => x.id === activeGroup.value)) activeGroup.value = list[0]?.id ?? '';
});
const editing = ref(false);
const zen = ref(false);
const modal = ref('');
const settingsTab = ref('general');
const selected = ref<Bookmark | null>(null);
const workspace = ref<HTMLElement>();
const searchInput = ref<HTMLInputElement>();
const engineButton = ref<HTMLButtonElement>();
const suggestionIndex = ref(-1);
const query = ref('');
const searchFocused = ref(false);
const engineMenu = ref(false);
const context = ref<{ x: number; y: number; group: string; toolbar: boolean } | null>(null);
const contextMenu = ref<HTMLElement>();
const menuButton = ref<HTMLButtonElement>();
const noticeOpen = ref(false);
const focusedNoticeId = ref('');
const highlightedBookmarkId = ref('');
const highlightedGroupId = ref('');
let highlightTimer: ReturnType<typeof setTimeout> | undefined;
const bannerVisible = computed(() =>
  Boolean(
    activeBanner.value &&
      !zen.value &&
      !editing.value &&
      !modal.value &&
      !engineMenu.value &&
      !searchFocused.value &&
      !query.value.trim(),
  ),
);
watch(modal, (openModal) => {
  if (openModal) {
    noticeOpen.value = false;
    context.value = null;
    toast.value = '';
  } else void nextTick(() => {
    if (document.activeElement === searchInput.value) searchFocused.value = false;
  });
}, { flush: 'sync' });
watch(noticeOpen, (open) => {
  if (open) {
    context.value = null;
    engineMenu.value = false;
  } else {
    focusedNoticeId.value = '';
  }
});
usePageUpdates(() =>
  Boolean(
    modal.value ||
      editing.value ||
      searchFocused.value ||
      query.value ||
      context.value ||
      noticeOpen.value,
  ),
);
const engines = [
  { id: 'metaso', name: '秘塔 AI', letter: 'M', color: '#2861da', url: 'https://metaso.cn/?q=' },
  { id: 'baidu', name: '百度', letter: '百', color: '#346cf9', url: 'https://www.baidu.com/s?wd=' },
  {
    id: 'google',
    name: 'Google',
    letter: 'G',
    color: '#4285f4',
    url: 'https://www.google.com/search?q=',
  },
  {
    id: 'bing',
    name: '必应',
    letter: 'b',
    color: '#0794ba',
    url: 'https://www.bing.com/search?q=',
  },
  {
    id: 'scholar',
    name: 'Google 学术',
    letter: 'G',
    color: '#4285f4',
    url: 'https://scholar.google.com/scholar?q=',
  },
  {
    id: 'pubmed',
    name: 'PubMed',
    letter: 'P',
    color: '#32638b',
    url: 'https://pubmed.ncbi.nlm.nih.gov/?term=',
  },
];
const engine = computed(() => engines.find((x) => x.id === state.engine) || engines[0]);
const clock = computed(() =>
  now.value.toLocaleTimeString('zh-CN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    ...(state.preferences.showSeconds ? { second: '2-digit' } : {}),
  }),
);
const dateLabel = computed(() => `${now.value.getMonth() + 1}月${now.value.getDate()}日`);
const weekday = computed(() => `星期${'日一二三四五六'[now.value.getDay()]}`);
const groupItems = computed(() =>
  groups.value.map((group) => {
    const items = siblings(group.id);
    return {
      ...group,
      items,
      serviceCount: items.filter((item) => item.type === 'icon' && safeUrl(item.url || '')).length,
    };
  }),
);
const folderItems = computed(() => (selected.value ? childrenOf(selected.value.id) : []));
const resultIcons = { folder: Folder, group: LayoutGrid, tool: Wrench, bookmark: Globe2,
  address: Globe2, service: Sparkles, ask: Sparkles, web: Search };
const suggestions = computed<SearchResult[]>(() => {
  if (!searchFocused.value || engineMenu.value) return [];
  const term = query.value.trim();
  const results = findResults(term);
  if (term) {
    results.push({ kind: 'web', title: `使用 ${engine.value.name} 搜索「${term}」` });
    results.push({ kind: 'ask', title: aiDraft.value.body ? `追加到 AI 草稿：「${term}」` : `向 AI 提问：「${term}」` });
  }
  return results;
});
const showSuggestions = computed(
  () => suggestions.value.length > 0,
);
const activeSuggestion = computed(() => suggestions.value[suggestionIndex.value]);
watch(suggestions, () => {
  suggestionIndex.value = -1;
  document.getElementById('bookmark-suggestions')?.scrollTo(0, 0);
}, { flush: 'sync' });
watch(engineMenu, (open) => {
  if (open) document.querySelector<HTMLButtonElement>('.engine-menu .selected')?.focus();
}, { flush: 'post' });
watch(activeGroup, scrollGroupNavIntoView, { flush: 'post' });
const gradients: Record<string, string> = {
  ocean: 'linear-gradient(140deg,#66bad0,#b1dcdf 50%,#e4eac8)',
  dusk: 'linear-gradient(145deg,#847da4,#d6a6a0 55%,#efd2b1)',
  forest: 'linear-gradient(135deg,#346967,#8eaa8f 55%,#cfcead)',
};
// Uploaded wallpapers live in IndexedDB; preferences only keep a marker such as idb:wallpaper:<time>.
const wallpaperUrl = ref('');
let wallpaperObjectUrl = '';
watch(
  () => state.preferences.background,
  async (background) => {
    let url = background;
    if (isStoredWallpaper(background)) {
      const blob = await loadWallpaper().catch(() => null);
      if (state.preferences.background !== background) return;
      url = blob ? URL.createObjectURL(blob) : theme.wallpaper!;
    }
    if (wallpaperObjectUrl) URL.revokeObjectURL(wallpaperObjectUrl);
    wallpaperObjectUrl = url.startsWith('blob:') ? url : '';
    wallpaperUrl.value = url;
  },
  { immediate: true },
);
const backgroundStyle = computed(() => ({
  backgroundImage:
    gradients[state.preferences.background] ||
    (wallpaperUrl.value ? `url("${wallpaperUrl.value}")` : 'none'),
  filter: `blur(${state.preferences.blur}px)`,
}));
const cssVars = computed(() => ({ '--grid-gap': `${state.preferences.gap}px` }));
const modalTitle = computed(
  () =>
    ({
      folder: selected.value?.name,
      settings: '设置',
      bookmark: selected.value ? '编辑标签' : '添加标签',
      category: selected.value ? '编辑分类' : '新建分类',
      trash: '回收站',
      todo: '待办事项',
      noteApp: '记事本',
      pomodoro: '番茄钟',
      calendar: '日历',
      weather: `${cityWeather.value?.name || ''}天气`,
      ai: 'AI 助手',
      aiSites: '管理助手',
      food: '今天吃什么',
      muyu: '电子木鱼',
      imageConversion: '图片格式转换',
      amountConversion: '金额换算',
    })[modal.value] || 'ZTab',
);

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
function switchGroup(id: string) {
  activeGroup.value = id;
  editing.value = false;
  context.value = null;
  void nextTick(() => scrollWorkspaceToGroup(id));
}
function updateActiveGroup() {
  const root = workspace.value;
  if (!root) return;
  const sections = [...root.querySelectorAll<HTMLElement>('.bookmark-group')];
  if (!sections.length) return;

  const marker = root.getBoundingClientRect().top + 30;
  let current = sections[0];
  for (const section of sections) {
    if (section.getBoundingClientRect().top > marker) break;
    current = section;
  }
  if (root.scrollTop + root.clientHeight >= root.scrollHeight - 1) current = sections.at(-1)!;
  if (current.dataset.groupId) activeGroup.value = current.dataset.groupId;
}
function openSettings(tab = 'general') {
  settingsTab.value = tab;
  modal.value = 'settings';
  context.value = null;
}
function search() {
  const key = query.value.trim();
  if (key) {
    openLink(engine.value.url + encodeURIComponent(key));
    searchFocused.value = false;
    engineMenu.value = false;
  }
}
function openSuggestion(result: SearchResult) {
  if (result.kind === 'web') return search();
  const term = query.value.trim();
  searchFocused.value = false;
  query.value = '';
  const item = result.item;
  if (result.kind === 'ask') {
    const existing = aiDraft.value.body;
    if (term !== existing.trim()) aiDraft.value.body = existing ? `${existing}\n${term}` : term;
    modal.value = 'ai';
  } else if (item?.type === 'pageGroup') {
    zen.value = false;
    switchGroup(item.id);
    triggerHighlight('', item.id);
  } else if (item && ['topSearch', 'recentOpened', 'intranetStatus'].includes(item.name_en || '')) {
    locateBookmark(item);
  } else if (item) {
    activate(item);
  } else if (result.url) {
    openLink(result.url);
  }
}
function leaveSearch(event: FocusEvent) {
  const area = event.currentTarget as HTMLElement;
  if (!area.contains(event.relatedTarget as Node | null)) engineMenu.value = false;
}
function revealSuggestion() {
  if (suggestionIndex.value < 0) return;
  document.getElementById(`suggestion-${suggestionIndex.value}`)?.scrollIntoView({ block: 'nearest' });
}
function handleSearchKey(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === 'Enter' && showSuggestions.value && activeSuggestion.value) {
    event.preventDefault();
    openSuggestion(activeSuggestion.value);
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  searchFocused.value = true;
  const count = suggestions.value.length;
  if (!count) return;
  event.preventDefault();
  const direction = event.key === 'ArrowDown' ? 1 : -1;
  const current = suggestionIndex.value < 0 && direction < 0 ? 0 : suggestionIndex.value;
  suggestionIndex.value = (current + direction + count) % count;
  void nextTick(revealSuggestion);
}
function activate(item: Bookmark) {
  context.value = null;
  if (item.type === 'icon' && safeUrl(item.url || '')) recordRecent(item);
  if (item.component === 'iconGroup') {
    selected.value = item;
    modal.value = 'folder';
    return;
  }
  if (item.type === 'component') {
    selected.value = item;
    modal.value = item.name_en || '';
    return;
  }
  switch (item.url) {
    case 'tab://setting':
      openSettings();
      return;
    case 'tab://background':
      openSettings('wallpaper');
      return;
    case 'tab://editAll':
      editing.value = !editing.value;
      return;
    case 'tab://addicon':
      addBookmark();
      return;
    case '/noteApp':
      modal.value = 'noteApp';
      return;
    default:
      if (item.url) openLink(item.url);
  }
}
const form = ref({
  name: '',
  aliases: '',
  url: '',
  src: '',
  size: '1x1',
  pageGroup: '',
  pid: null as string | null,
  folder: false,
});
const formError = ref('');
const selectionChanged = computed(() => !!selected.value && !state.links.includes(selected.value));
const destinationFolders = computed(() => siblings(form.value.pageGroup).filter((item) => item.component === 'iconGroup'));
function addBookmark(folder = false, parent?: string) {
  selected.value = null;
  form.value = {
    name: '',
    aliases: '',
    url: '',
    src: '',
    size: folder ? '2x2' : '1x1',
    pageGroup: (parent && state.links.find((item) => item.id === parent)?.pageGroup) || context.value?.group || activeGroup.value,
    pid: parent || null,
    folder,
  };
  formError.value = '';
  modal.value = 'bookmark';
  context.value = null;
}
function bookmarkForm(item: Bookmark) {
  return {
    name: item.name,
    aliases: item.aliases || '',
    url: item.url || '',
    src: item.src || '',
    size: item.size || '1x1',
    pageGroup: item.pageGroup || activeGroup.value,
    pid: item.pid || null,
    folder: item.component === 'iconGroup',
  };
}
function editBookmark(item: Bookmark) {
  selected.value = item;
  form.value = bookmarkForm(item);
  formError.value = '';
  modal.value = 'bookmark';
}
function saveBookmark() {
  if (selectionChanged.value) return;
  if (!form.value.name.trim()) {
    formError.value = '请输入标签名称';
    return;
  }
  const component = selected.value?.type === 'component' || form.value.folder;
  let url = form.value.url.trim();
  if (!component) {
    if (url && !/^[a-z][a-z\d+.-]*:/i.test(url) && !url.startsWith('/')) url = 'https://' + url;
    if (!safeUrl(url, true)) {
      formError.value = '请输入有效的网址，例如 https://example.com';
      return;
    }
  }
  if (
    form.value.src &&
    !form.value.src.startsWith('/assets/') &&
    form.value.src !== '/favicon.svg' &&
    !safeUrl(form.value.src)
  ) {
    formError.value = '图标地址需要是有效的 HTTP 或 HTTPS 链接';
    return;
  }
  const { pageGroup, pid } = form.value;
  const existing = selected.value;
  if (!groups.value.some((group) => group.id === pageGroup) ||
      (pid && !destinationFolders.value.some((folder) => folder.id === pid))) {
    formError.value = '标签或目标位置已变更，请重新选择';
    return;
  }
  if (existing && JSON.stringify(form.value) === JSON.stringify(bookmarkForm(existing))) {
    modal.value = '';
    return;
  }
  rememberBookmarks();
  if (existing) {
    existing.name = form.value.name.trim();
    existing.aliases = form.value.aliases.trim() || undefined;
    existing.size = form.value.size;
    placeBookmark(existing, pageGroup, pid);
    if (!component) {
      existing.url = url;
      existing.src = form.value.src || '/favicon.svg';
    }
  } else
    state.links.push({
      id: crypto.randomUUID(),
      name: form.value.name.trim(),
      aliases: form.value.aliases.trim() || undefined,
      url: form.value.folder ? 'iconGroup' : url,
      src: form.value.src || '/favicon.svg',
      size: form.value.size,
      type: form.value.folder ? 'component' : 'icon',
      ...(form.value.folder ? { component: 'iconGroup' } : {}),
      pageGroup: form.value.pageGroup,
      pid: form.value.pid,
      sort: (siblings(pageGroup, pid).at(-1)?.sort ?? -1) + 1,
      bgColor: '#fff',
    });
  modal.value = '';
  notify(selected.value ? '标签已更新' : '标签已添加', true);
}
const categoryName = ref('');
const categoryIcon = ref('');
function addCategory(item?: Bookmark) {
  selected.value = item || null;
  categoryName.value = item?.name || '';
  categoryIcon.value = (item ? item.src : groups.value[0]?.src) ?? '';
  modal.value = 'category';
}
function saveCategory() {
  if (!categoryName.value.trim() || selectionChanged.value) return;
  rememberBookmarks();
  if (selected.value) {
    selected.value.name = categoryName.value.trim();
    selected.value.src = categoryIcon.value;
  } else {
    const id = crypto.randomUUID();
    state.links.push({
      id,
      name: categoryName.value.trim(),
      src: categoryIcon.value,
      type: 'pageGroup',
      sort: groups.value.length,
    });
    switchGroup(id);
  }
  modal.value = '';
  notify('分类已保存', true);
}
const dragging = ref<Bookmark>();
const dropTarget = ref<{ id: string; mode: DropMode }>();
function endDrag() {
  dragging.value = undefined;
  dropTarget.value = undefined;
}
watch(() => state.links, (links) => {
  endDrag();
  if (!selected.value || !['folder', 'bookmark', 'category'].includes(modal.value)) return;
  const current = links.find((item) => item.id === selected.value?.id);
  if (modal.value === 'folder') {
    if (current?.component === 'iconGroup') selected.value = current;
    else modal.value = '';
  } else if (current && JSON.stringify(current) === JSON.stringify(selected.value)) {
    selected.value = current;
  }
});
function hoverBookmark(event: DragEvent, target: Bookmark) {
  const source = dragging.value;
  if (!editing.value || !source) return;
  const mode = dropMode(source, target, event);
  if (!mode) {
    dropTarget.value = undefined;
    return;
  }
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  if (dropTarget.value?.id !== target.id || dropTarget.value.mode !== mode) {
    dropTarget.value = { id: target.id, mode };
  }
}
function finishDrop(event: DragEvent, target: Bookmark) {
  const source = dragging.value;
  endDrag();
  if (!editing.value || !source || !state.links.includes(source) ||
      event.dataTransfer?.getData('application/x-ztab-id') !== source.id) return;
  const mode = dropMode(source, target, event);
  if (mode) dropBookmark(source, target, mode);
}
function moveSelected(direction: number) {
  const current = selected.value;
  if (!current?.pageGroup) return;
  const items = siblings(current.pageGroup, current.pid);
  const index = items.indexOf(current);
  if (index < 0) return;
  const target = items[index + direction];
  if (target) reorder(current, target, direction > 0);
}
async function showContext(event: MouseEvent) {
  const toolbar = event.currentTarget === menuButton.value;
  if (toolbar && context.value?.toolbar) {
    context.value = null;
    return;
  }
  engineMenu.value = false;
  noticeOpen.value = false;
  searchFocused.value = false;
  const anchor = toolbar ? menuButton.value?.getBoundingClientRect() : undefined;
  const section = (event.target as HTMLElement).closest<HTMLElement>('[data-group-id]');
  context.value = {
    x: anchor?.left ?? event.clientX,
    y: anchor?.bottom ?? event.clientY,
    group: section?.dataset.groupId || activeGroup.value,
    toolbar,
  };
  await nextTick();
  const menu = contextMenu.value;
  if (!context.value || !menu) return;
  context.value.x = Math.max(8, Math.min(context.value.x, innerWidth - menu.offsetWidth - 8));
  context.value.y = Math.max(8, Math.min(context.value.y, innerHeight - menu.offsetHeight - 8));
  menu.querySelector('button')?.focus({ preventScroll: true });
}
function menuKeydown(event: KeyboardEvent) {
  const menu = contextMenu.value;
  if (!menu) return;
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.stopPropagation();
    if (context.value?.toolbar) menuButton.value?.focus({ preventScroll: true });
    context.value = null;
    return;
  }
  const grid = getComputedStyle(menu).display === 'grid';
  const horizontal = grid && ['ArrowLeft', 'ArrowRight'].includes(event.key);
  if (!horizontal && !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [...menu.querySelectorAll('button')];
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
  const step = direction * (grid && !horizontal ? 2 : 1);
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (current + step + items.length) % items.length;
  items[index]?.focus();
}
function triggerHighlight(bookmarkId: string, groupId = '') {
  clearTimeout(highlightTimer);
  highlightedBookmarkId.value = bookmarkId;
  highlightedGroupId.value = groupId;
  highlightTimer = setTimeout(() => {
    highlightedBookmarkId.value = '';
    highlightedGroupId.value = '';
  }, 3800);
}
function scrollWorkspaceToGroup(id: string, behavior: ScrollBehavior = scrollBehavior()) {
  const section = [
    ...(workspace.value?.querySelectorAll<HTMLElement>('.bookmark-group') ?? []),
  ].find((item) => item.dataset.groupId === id);
  if (section && workspace.value) {
    workspace.value.scrollTo({ top: section.offsetTop, behavior });
  }
  return section;
}
function scrollGroupNavIntoView(groupId: string) {
  const navBtn = [
    ...document.querySelectorAll<HTMLElement>('.group-navigation [data-nav-group-id]'),
  ].find((el) => el.dataset.navGroupId === groupId);
  navBtn?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest', inline: 'nearest' });
}
function openNoticeInPanel(id: string) {
  modal.value = '';
  context.value = null;
  engineMenu.value = false;
  focusedNoticeId.value = id;
  noticeOpen.value = true;
}
function locateGroupFromAnnouncement(announcement: Announcement) {
  const action = announcement.action;
  const groupId =
    action?.type === 'group' || action?.type === 'bookmark' ? action.groupId : undefined;
  const group = groupId ? groups.value.find((item) => item.id === groupId) : undefined;
  if (!group) {
    notify('当前页面未找到该分类');
    return;
  }
  zen.value = false;
  editing.value = false;
  context.value = null;
  modal.value = '';
  noticeOpen.value = false;
  activeGroup.value = group.id;
  triggerHighlight('', group.id);
  void nextTick(() => {
    scrollWorkspaceToGroup(group.id, 'auto');
    scrollGroupNavIntoView(group.id);
  });
  notify(`已切换到「${group.name}」分组`);
}
function locateBookmarkFromAnnouncement(
  announcement: Announcement,
  options: { openPanelOnMissing?: boolean } = {},
) {
  const action = announcement.action;
  if (!action || action.type !== 'bookmark') return;

  const target = state.links.find(
    (item) => item.id === action.bookmarkId && item.type !== 'pageGroup',
  );
  if (!target) {
    if (options.openPanelOnMissing) {
      openNoticeInPanel(announcement.id);
    } else {
      notify('当前页面未找到该书签');
    }
    return;
  }
  locateBookmark(target, action.groupId);
}
function locateBookmark(target: Bookmark, groupId?: string) {
  zen.value = false;
  editing.value = false;
  context.value = null;
  noticeOpen.value = false;

  if (target.pid) {
    let rootFolder = state.links.find((item) => item.id === target.pid);
    const seen = new Set<string>();
    while (rootFolder?.pid && !seen.has(rootFolder.id)) {
      seen.add(rootFolder.id);
      const parent = state.links.find((item) => item.id === rootFolder!.pid);
      if (!parent) break;
      rootFolder = parent;
    }
    if (rootFolder) {
      if (rootFolder.pageGroup) {
        activeGroup.value = rootFolder.pageGroup;
        void nextTick(() => scrollWorkspaceToGroup(rootFolder!.pageGroup!, 'auto'));
      }
      selected.value = rootFolder;
      modal.value = 'folder';
      triggerHighlight(target.id, rootFolder.pageGroup || '');
      void nextTick(() => {
        const folderItem = [
          ...document.querySelectorAll<HTMLElement>('[data-folder-item-id]'),
        ].find((el) => el.dataset.folderItemId === target.id);
        folderItem?.scrollIntoView({ behavior: scrollBehavior(), block: 'center', inline: 'nearest' });
        folderItem?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
      });
      notify(`已在文件夹「${rootFolder.name}」中定位到「${target.name}」`);
      return;
    }
  }

  modal.value = '';
  const targetGroupId = target.pageGroup || groupId || activeGroup.value;
  activeGroup.value = targetGroupId;
  triggerHighlight(target.id, targetGroupId);
  void nextTick(() => {
    const section = scrollWorkspaceToGroup(targetGroupId, 'auto');
    scrollGroupNavIntoView(targetGroupId);
    const tile = section
      ? [...section.querySelectorAll<HTMLElement>('.nav-tile')].find(
          (el) => el.dataset.id === target.id,
        )
      : undefined;
    if (section && tile) {
      const tileRect = tile.getBoundingClientRect();
      const sectionRect = section.getBoundingClientRect();
      const relativeTop = tileRect.top - sectionRect.top + section.scrollTop;
      const targetTop = Math.max(
        0,
        relativeTop - Math.round((section.clientHeight - tileRect.height) / 2),
      );
      section.scrollTo({ top: targetTop, behavior: scrollBehavior() });
      tile.querySelector<HTMLButtonElement>('.tile-button')?.focus({ preventScroll: true });
    }
  });

  const groupName = groups.value.find((group) => group.id === targetGroupId)?.name;
  if (groupId && targetGroupId !== groupId && groupName) {
    notify(`已在「${groupName}」分组定位到「${target.name}」`);
  } else {
    notify(`已定位到「${target.name}」`);
  }
}
function focusSearchFromAnnouncement() {
  modal.value = '';
  context.value = null;
  engineMenu.value = false;
  noticeOpen.value = false;
  void nextTick(() => {
    const input = searchInput.value;
    if (!input) return;
    input.focus();
    const len = input.value.length;
    try {
      input.setSelectionRange(len, len);
    } catch {
      // Ignore selection range errors on unsupported input states.
    }
    searchFocused.value = true;
  });
}
function openTrashFromAnnouncement() {
  noticeOpen.value = false;
  modal.value = 'trash';
}
function handleBannerAction(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
  const action = announcement.action;
  if (!action || action.type === 'details') {
    openNoticeInPanel(announcement.id);
    return;
  }
  switch (action.type) {
    case 'bookmark':
      locateBookmarkFromAnnouncement(announcement, { openPanelOnMissing: true });
      return;
    case 'group':
      locateGroupFromAnnouncement(announcement);
      return;
    case 'search':
      focusSearchFromAnnouncement();
      return;
    case 'url':
      openLink(action.url);
      return;
  }
}
function handleBannerDismiss(announcement: Announcement) {
  dismissAnnouncementBanner(announcement.id);
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing || modal.value) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    context.value = null;
    noticeOpen.value = false;
    engineMenu.value = false;
    searchInput.value?.focus();
    searchInput.value?.select();
    searchFocused.value = true;
    return;
  }
  if (event.key === 'Escape') {
    if (engineMenu.value) engineButton.value?.focus();
    context.value = null;
    engineMenu.value = false;
    searchFocused.value = false;
    editing.value = false;
  }
  const target = event.target as HTMLElement;
  if (canUndo.value && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey &&
      event.key.toLowerCase() === 'z' && !target.isContentEditable && !target.closest('input,textarea,select')) {
    event.preventDefault();
    undoBookmarks();
  }
  if (
    event.key === '/' &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) &&
    !noticeOpen.value
  ) {
    event.preventDefault();
    searchInput.value?.focus();
    searchFocused.value = true;
  }
}
function clickAway() {
  context.value = null;
  engineMenu.value = false;
}
function onResize() {
  context.value = null;
  revealSuggestion();
}
let stopLiveData: (() => void) | undefined;
let stopAnnouncements: (() => void) | undefined;
onMounted(() => {
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', keydown);
  window.addEventListener('click', clickAway);
  stopLiveData = startLiveData();
  stopAnnouncements = startAnnouncements();
});
onUnmounted(() => {
  window.removeEventListener('resize', onResize);
  clearTimeout(highlightTimer);
  window.removeEventListener('keydown', keydown);
  window.removeEventListener('click', clickAway);
  stopLiveData?.();
  stopAnnouncements?.();
  if (wallpaperObjectUrl) URL.revokeObjectURL(wallpaperObjectUrl);
});
function imported() {
  if (groups.value[0]) switchGroup(groups.value[0].id);
}
</script>

<template>
  <div
    class="navigation-app"
    :class="{
      zen,
      'without-dock': !state.preferences.showDock,
      'has-announcement-banner': bannerVisible,
    }"
    :style="cssVars"
    @dragend="endDrag"
    @contextmenu.self.prevent="showContext"
  >
    <div class="wallpaper" :style="backgroundStyle"></div>
    <div
      class="wallpaper-shade"
      :style="{ background: `rgba(0,0,0,${state.preferences.dim})` }"
    ></div>
    <aside class="sidebar" aria-label="分类导航" :inert="zen">
      <button
        class="brand"
        aria-label="ZTab，回到首页"
        @click="groups[0] && switchGroup(groups[0].id)"
      >
        <img :src="theme.logo!" alt="ZTab" />
      </button>
      <nav class="group-navigation">
        <button
          v-for="group in groups"
          :key="group.id"
          :data-nav-group-id="group.id"
          :data-drop="dropTarget?.id === group.id ? dropTarget.mode : undefined"
          @dragover="hoverBookmark($event, group)"
          @dragleave="dropTarget = undefined"
          @drop.prevent="finishDrop($event, group)"
          :class="{
            active: activeGroup === group.id,
            'group-cue': highlightedGroupId === group.id,
          }"
          :aria-current="activeGroup === group.id ? 'page' : undefined"
          :title="group.name"
          @click="switchGroup(group.id)"
          @contextmenu.prevent="addCategory(group)"
        >
          <img v-if="group.src" :src="group.src" alt="" />
          <Globe2 v-else :size="24" :stroke-width="1.6" aria-hidden="true" />
          <span>{{ group.name }}</span></button
        ><button class="add-category" aria-label="添加分类" @click="addCategory()">
          <Plus :size="28" :stroke-width="1.5" />
        </button>
      </nav>
      <button class="sidebar-settings" aria-label="打开设置" @click="openSettings()">
        <Settings :size="23" :stroke-width="1.5" />
      </button>
    </aside>
    <button
      v-if="!zen"
      ref="menuButton"
      class="icon-button bookmark-menu-button"
      aria-label="书签菜单"
      aria-haspopup="menu"
      :aria-expanded="!!context?.toolbar"
      :aria-controls="context?.toolbar ? 'bookmark-menu' : undefined"
      @click.stop="showContext"
    >
      <Ellipsis :size="24" aria-hidden="true" />
    </button>
    <div class="top-actions" :class="{ 'notice-open': noticeOpen }">
      <NotificationCenter
        v-model:open="noticeOpen"
        :focused-id="focusedNoticeId"
        @locate-bookmark="locateBookmarkFromAnnouncement"
        @locate-group="locateGroupFromAnnouncement"
        @focus-search="focusSearchFromAnnouncement"
        @open-trash="openTrashFromAnnouncement"
      /><button
        class="icon-button"
        title="本地数据与备份"
        aria-label="数据管理"
        @click="openSettings('data')"
      >
        <UserCircle :size="22" :stroke-width="1.5" /></button
      ><button
        class="icon-button"
        :title="zen ? '退出简约模式' : '简约模式'"
        :aria-label="zen ? '退出简约模式' : '简约模式'"
        :aria-pressed="zen"
        @click="editing = false; zen = !zen"
      >
        <Leaf :size="22" :stroke-width="1.5" /></button
      ><button
        class="icon-button"
        title="关于导航"
        aria-label="关于导航"
        @click="openSettings('about')"
      >
        <Globe2 :size="22" :stroke-width="1.5" />
      </button>
    </div>
    <main id="main-content">
      <h1 class="sr-only">ZTab</h1>
      <header class="hero">
        <button class="clock" aria-label="查看日历" @click="modal = 'calendar'">
          <span class="clock-time">{{ clock }}</span
          ><span class="clock-date"
            ><span>{{ dateLabel }}</span
            ><span>{{ weekday }}</span
            ><span v-if="lunarToday.label">{{ lunarToday.label }}</span
            ><span>{{ lunarToday.ganZhi }}</span></span
          >
        </button>
        <div class="search-area" @click.stop="context = null" @focusout="leaveSearch">
          <form class="search-bar" role="search" @submit.prevent="search">
            <button
              ref="engineButton"
              class="engine-button"
              type="button"
              :aria-label="`搜索引擎：${engine.name}`"
              :aria-expanded="engineMenu"
              @mousedown.prevent
              @click="
                engineMenu = !engineMenu;
                searchFocused = false;
              "
            >
              <img v-if="engine.id === 'metaso'" :src="theme.searchIcon!" alt="" /><b
                v-else
                :style="{ color: engine.color }"
                >{{ engine.letter }}</b
              ><ChevronDown :size="16" /></button
            ><input
              ref="searchInput"
              v-model="query"
              role="combobox"
              aria-autocomplete="list"
              :aria-controls="showSuggestions ? 'bookmark-suggestions' : undefined"
              :aria-expanded="showSuggestions"
              :aria-activedescendant="
                showSuggestions && suggestionIndex >= 0 ? `suggestion-${suggestionIndex}` : undefined
              "
              aria-keyshortcuts="/ Control+K Meta+K"
              aria-label="搜索网页、书签、分类和工具"
              placeholder="搜索网页、书签或工具"
              autocomplete="off"
              @focus="
                searchFocused = true;
                engineMenu = false;
              "
              @input="searchFocused = true"
              @click="searchFocused = true"
              @keydown="handleSearchKey"
              @blur="searchFocused = false"
            />
            <button
              v-if="query"
              type="button"
              class="clear-search"
              aria-label="清空搜索"
              @mousedown.prevent
              @click="
                query = '';
                searchInput?.focus();
              "
            >
              <X :size="17" /></button
            ><button type="submit" class="search-submit" aria-label="搜索" @mousedown.prevent>
              <Search :size="23" :stroke-width="1.6" />
            </button>
          </form>
          <div v-if="engineMenu" class="engine-menu">
            <button
              v-for="e in engines"
              :key="e.id"
              :aria-pressed="state.engine === e.id"
              :class="{ selected: state.engine === e.id }"
              @click="
                state.engine = e.id;
                engineMenu = false;
                searchInput?.focus();
              "
            >
              <b :style="{ color: e.color }">{{ e.letter }}</b
              ><span>{{ e.name }}</span
              ><Check v-if="state.engine === e.id" :size="16" />
            </button>
          </div>
          <div
            v-if="showSuggestions"
            id="bookmark-suggestions"
            class="search-suggestions"
            role="listbox"
            aria-label="全局搜索结果"
          >
            <span class="suggestions-heading" role="presentation">
              {{ !query.trim() ? '最近打开' : suggestions.length === 2 ? '没有本地匹配，试试以下操作' : '快捷访问' }}
            </span>
            <button
              v-for="(result, index) in suggestions"
              :id="`suggestion-${index}`"
              :key="result.item?.id || result.url || result.kind"
              :class="{ 'web-search-option': result.kind === 'web', 'ask-option': result.kind === 'ask' }"
              role="option"
              tabindex="-1"
              :aria-selected="index === suggestionIndex"
              @mousedown.prevent
              @click="openSuggestion(result)"
            >
              <img v-if="result.icon" :key="result.icon" :src="result.icon" alt="" @error.once="($event.target as HTMLImageElement).src = '/favicon.svg'" />
              <component v-else :is="resultIcons[result.kind]" class="suggestion-icon" :size="19" aria-hidden="true" />
              <span v-if="result.kind === 'ask' || result.kind === 'web'">{{ result.title }}</span>
              <span v-else>
                <template v-for="(part, position) in highlightParts(result.title, query)" :key="position">
                  <mark v-if="position % 2">{{ part }}</mark><template v-else>{{ part }}</template>
                </template>
                <small v-if="result.detail">
                  <template v-for="(part, position) in highlightParts(result.detail, query)" :key="position">
                    <mark v-if="position % 2">{{ part }}</mark><template v-else>{{ part }}</template>
                  </template>
                </small>
              </span>
              <CornerDownLeft v-if="index === suggestionIndex || (!activeSuggestion && result.kind === 'web')" :size="16" aria-hidden="true" />
              <ExternalLink v-else-if="result.url" :size="14" aria-hidden="true" />
              <ArrowRight v-else :size="15" aria-hidden="true" />
            </button>
          </div>
        </div>
        <AnnouncementBanner
          :announcement="activeBanner"
          :visible="bannerVisible"
          @action="handleBannerAction"
          @dismiss="handleBannerDismiss"
        />
      </header>
      <div
        ref="workspace"
        :inert="zen"
        class="workspace"
        role="region"
        aria-label="书签分类"
        @scroll.passive="updateActiveGroup"
        @contextmenu.self.prevent="showContext"
      >
        <section
          v-for="group in groupItems"
          :key="group.id"
          class="bookmark-group"
          :data-group-id="group.id"
          :aria-label="`${group.name}书签`"
          @contextmenu.self.prevent="showContext"
        >
          <h2 class="bookmark-group-title sr-only">{{ group.name }}</h2>
          <div class="bookmark-grid" @contextmenu.self.prevent="showContext">
            <IntranetCard v-if="group.id === intranetGroupId" :service-count="group.serviceCount" />
            <NavTile
              v-for="item in group.items"
              :key="item.id"
              :item="item"
              :editing="editing"
              :highlighted="highlightedBookmarkId === item.id"
              @activate="activate"
              @edit="editBookmark"
              @remove="removeBookmark"
              :data-drop="dropTarget?.id === item.id ? dropTarget.mode : undefined"
              @start="dragging = $event"
              @hover="hoverBookmark"
              @dragleave="dropTarget = undefined"
              @drop="finishDrop"
            />
            <button
              v-if="!group.items.length"
              class="empty-category"
              @click="switchGroup(group.id); addBookmark()"
            >
              <Plus :size="28" /><span>添加第一个标签</span>
            </button>
          </div>
        </section>
      </div>
    </main>
    <div v-if="editing" class="editing-toolbar">
      <GripVertical :size="17" /><span>{{ dragging ? '拖到分类移动，叠放网站合并' : '点按编辑，拖动排序' }}</span
      ><button v-if="canUndo" aria-label="撤销上一步" title="撤销上一步" @click="undoBookmarks"><RotateCcw :size="16" /></button
      ><button @click="addBookmark()"><Plus :size="15" />添加</button
      ><button class="edit-done" @click="editing = false"><Check :size="16" />完成</button>
    </div>
    <nav v-if="state.preferences.showDock" class="dock" aria-label="快捷访问" :inert="zen">
      <button
        v-for="item in state.dock"
        :key="item.id"
        :aria-label="`快捷打开${item.name}`"
        :title="item.name"
        @click="activate(item)"
      >
        <img
          :src="item.src"
          alt=""
          :style="{ background: item.bgColor || '#fff' }"
          draggable="false"
        />
      </button>
      <div class="dock-divider"></div>
      <button
        class="dock-trash"
        aria-label="回收站"
        :title="`回收站 · ${state.trash.length} 个项目`"
        @click="modal = 'trash'"
      >
        <img :src="theme.trash!" alt="" /><span v-if="state.trash.length" class="trash-count">{{
          state.trash.length
        }}</span>
      </button>
    </nav>
    <footer class="site-footer" :inert="zen">
      <button @click="openSettings('about')">ZTab</button>
      <span class="site-footer-divider" aria-hidden="true"></span>
      <DailyVisits />
      <span class="site-footer-divider" aria-hidden="true"></span>
      <OnlineVisitors />
    </footer>
    <Transition name="toast"
      ><div v-if="toast && !modal && !context" class="toast-message" role="status">
        <Check :size="16" />{{ toast }}
        <button v-if="toastUndo && canUndo" @click="undoBookmarks">撤销</button>
      </div></Transition
    >
    <div v-if="context?.toolbar" class="bookmark-menu-dismiss" aria-hidden="true"></div>
    <div
      v-if="context"
      id="bookmark-menu"
      ref="contextMenu"
      class="context-menu"
      :style="{ left: context.x + 'px', top: context.y + 'px' }"
      role="menu"
      aria-label="书签操作"
      @keydown="menuKeydown"
      @click.stop
    >
      <button role="menuitem" @click="addBookmark()"><Plus :size="16" />添加标签</button
      ><button role="menuitem" @click="addBookmark(true)"><FolderPlus :size="16" />新文件夹</button
      ><button
        role="menuitem"
        @click="
          editing = !editing;
          context = null;
        "
      >
        <Pencil :size="16" />{{ editing ? '完成编辑' : '批量编辑' }}</button>
      <button role="menuitem" @click="addCategory(groups.find((group) => group.id === context?.group))">
        <LayoutGrid :size="16" />编辑分类
      </button>
      <button role="menuitem" @click="modal = 'trash'"><Trash2 :size="16" />回收站</button>
      <hr />
      <button role="menuitem" @click="openSettings('wallpaper')"><Image :size="16" />更换壁纸</button>
      <button role="menuitem" @click="openSettings()"><Settings :size="16" />设置</button>
    </div>
    <Modal
      v-if="modal"
      :key="modal"
      :title="modalTitle!"
      :wide="modal === 'folder'"
      :drawer="modal === 'settings'"
      @close="modal = ''"
    >
      <template v-if="modal === 'folder'"
        ><div class="folder-toolbar">
          <span>{{ folderItems.length }} 个网站</span>
          <div>
            <button class="secondary-button" @click="editBookmark(selected!)">
              <Pencil :size="15" />编辑文件夹</button
            ><button class="primary-button" @click="addBookmark(false, selected!.id)">
              <Plus :size="15" />添加标签
            </button>
          </div>
        </div>
        <div class="folder-links">
          <div
            v-for="item in folderItems"
            :key="item.id"
            class="folder-link"
            :class="{ 'notice-highlighted': highlightedBookmarkId === item.id }"
            :data-folder-item-id="item.id"
          >
            <button @click="activate(item)" :title="item.tips">
              <img :src="item.src || '/favicon.svg'" alt="" @error.once="($event.target as HTMLImageElement).src = '/favicon.svg'" /><span>{{ item.name }}</span></button
            ><button
              class="folder-link-edit"
              :aria-label="`编辑${item.name}`"
              @click="editBookmark(item)"
            >
              <Pencil :size="13" />
            </button>
          </div>
          <p v-if="!folderItems.length" class="muted">文件夹还是空的，添加几个常用网站吧。</p>
        </div></template
      >
      <SettingsPanel v-else-if="modal === 'settings'" :initial="settingsTab" @imported="imported" />
      <form v-else-if="modal === 'bookmark'" class="bookmark-form" @submit.prevent="saveBookmark">
        <label class="form-label"
          >名称<input
            v-model="form.name"
            maxlength="60"
            placeholder="例如：Google 学术"
            required
            autofocus /></label
        ><template v-if="!form.folder && selected?.type !== 'component'"
          ><label class="form-label"
            >网址<input v-model="form.url" placeholder="https://example.com" required /></label
          ><label class="form-label"
            >图标地址（选填）<input v-model="form.src" placeholder="https://example.com/icon.png" /></label
        ></template>
        <label class="form-label">搜索别名（选填）
          <input v-model="form.aliases" maxlength="120" placeholder="多个别名用空格或逗号分隔" />
        </label>
        <div class="form-columns">
          <label class="form-label"
            >分类<select v-model="form.pageGroup" @change="form.pid = null">
              <option v-for="group in groups" :key="group.id" :value="group.id">
                {{ group.name }}
              </option>
            </select></label
          ><label class="form-label"
            >尺寸<select v-model="form.size">
              <option value="1x1">小图标 · 1 × 1</option>
              <option v-if="selected?.type !== 'component' && !form.folder" value="1x2">
                宽图标 · 1 × 2
              </option>
              <option v-if="form.folder || selected?.type === 'component'" value="2x2">
                方形卡片 · 2 × 2
              </option>
              <option v-if="form.folder || selected?.type === 'component'" value="2x4">
                宽卡片 · 2 × 4
              </option>
            </select></label
          >
        </div>
        <label v-if="!form.folder && selected?.type !== 'component' && (form.pid || destinationFolders.length)" class="form-label">
          文件夹<select v-model="form.pid">
            <option :value="null">不放入文件夹</option>
            <option v-for="folder in destinationFolders" :key="folder.id" :value="folder.id">{{ folder.name }}</option>
          </select>
        </label>
        <p v-if="selectionChanged" class="form-error" role="alert">这个标签已在其他页面更改或移除，请重新打开后编辑。</p>
        <p v-else-if="formError" class="form-error" role="alert">{{ formError }}</p>
        <div v-if="selected" class="bookmark-order">
          <span>排列顺序</span
          ><button type="button" class="secondary-button" :disabled="selectionChanged" @click="moveSelected(-1)">
            <ArrowLeft :size="15" />前移</button
          ><button type="button" class="secondary-button" :disabled="selectionChanged" @click="moveSelected(1)">
            后移<ArrowRight :size="15" />
          </button>
        </div>
        <div class="form-footer">
          <button
            v-if="selected"
            type="button"
            :disabled="selectionChanged"
            class="danger-button"
            @click="
              removeBookmark(selected!);
              modal = '';
            "
          >
            移入回收站</button
          ><button type="button" class="secondary-button" @click="modal = ''">取消</button
          ><button class="primary-button" :disabled="selectionChanged">保存标签</button>
        </div>
      </form>
      <form v-else-if="modal === 'category'" @submit.prevent="saveCategory">
        <label class="form-label"
          >分类名称<input
            v-model="categoryName"
            maxlength="10"
            placeholder="例如：工作"
            required
            autofocus
        /></label>
        <div class="category-icons">
          <button
            v-for="group in groups.slice(0, 5)"
            :key="group.id"
            type="button"
            :class="{ selected: categoryIcon === group.src }"
            :aria-label="`${group.name}图标`"
            @click="categoryIcon = group.src!"
          >
            <img :src="group.src" alt="" />
          </button>
        </div>
        <p v-if="selectionChanged" class="form-error" role="alert">这个分类已在其他页面更改或移除，请重新打开后编辑。</p>
        <button class="primary-button full-width" :disabled="selectionChanged">保存分类</button>
      </form>
      <div v-else-if="modal === 'trash'">
        <p class="muted">移除的标签会留在这里，随时可以找回来。</p>
        <div v-if="!state.trash.length" class="empty-state">
          <Trash2 :size="42" />
          <p>回收站是空的</p>
        </div>
        <ul class="trash-list">
          <li
            v-for="item in state.trash.filter(
              (x) => !x.pid || !state.trash.some((p) => p.id === x.pid),
            )"
            :key="item.id"
          >
            <img :src="item.src || '/favicon.svg'" alt="" @error.once="($event.target as HTMLImageElement).src = '/favicon.svg'" /><span>{{ item.name }}</span
            ><button class="secondary-button" @click="restoreBookmark(item)">
              <RotateCcw :size="14" />恢复
            </button>
          </li>
        </ul>
      </div>
      <template v-else-if="modal === 'aiSites'">
        <AiShortcuts manage />
        <div class="form-footer">
          <button class="secondary-button" @click="modal = 'ai'"><ArrowLeft :size="16" />返回提问</button>
        </div>
      </template>
      <UtilityPanel v-else :kind="modal" @manage-sites="modal = 'aiSites'" />
    </Modal>
  </div>
</template>
