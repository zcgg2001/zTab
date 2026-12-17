<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  CircleCheck,
  ExternalLink,
  Lightbulb,
  Megaphone,
  Pin,
  Sparkles,
  X,
} from 'lucide-vue-next';
import {
  CATEGORY_LABELS,
  announcementsFailed,
  announcementsLoading,
  formatAnnouncementDate,
  inboxAnnouncements,
  isAnnouncementUnread,
  markAllAnnouncementsRead,
  markAnnouncementRead,
  refreshAnnouncements,
  unreadCount,
  unreadInboxAnnouncements,
  type Announcement,
  type AnnouncementCategory,
} from '../announcements';
import { groups, openLink, safeUrl, state } from '../state';

const props = defineProps<{
  open: boolean;
  focusedId?: string;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  'locate-bookmark': [announcement: Announcement];
  'locate-group': [announcement: Announcement];
  'focus-search': [announcement: Announcement];
  'open-trash': [announcement: Announcement];
}>();

const filter = ref<'all' | 'unread'>('all');
const bellButton = ref<HTMLButtonElement>();
const panelEl = ref<HTMLElement>();

const bellLabel = computed(() =>
  unreadCount.value > 0 ? `通知中心，${unreadCount.value} 条未读` : '通知中心',
);

const displayedItems = computed(() =>
  filter.value === 'unread' ? unreadInboxAnnouncements.value : inboxAnnouncements.value,
);

function categoryIcon(category: AnnouncementCategory) {
  switch (category) {
    case 'new_site':
      return Sparkles;
    case 'update':
      return CircleCheck;
    case 'tip':
      return Lightbulb;
    case 'maintenance':
      return Megaphone;
  }
}

function groupNameById(groupId?: string): string {
  if (!groupId) return '';
  return groups.value.find((group) => group.id === groupId)?.name || '';
}

function resolveBookmarkState(announcement: Announcement) {
  const action = announcement.action;
  if (!action || action.type !== 'bookmark') return null;

  const existing = state.links.find(
    (item) => item.id === action.bookmarkId && item.type !== 'pageGroup',
  );
  if (existing) {
    let label = action.label || '去看看';
    if (existing.pid) {
      const folder = state.links.find((item) => item.id === existing.pid);
      label = folder ? `在「${folder.name}」文件夹查看` : `定位「${existing.name}」`;
    } else if (existing.pageGroup && existing.pageGroup !== action.groupId) {
      const currentGroup = groupNameById(existing.pageGroup);
      label = currentGroup ? `前往 ${currentGroup} 分组定位` : `定位「${existing.name}」`;
    }
    return { status: 'present' as const, label };
  }

  const trashed = state.trash.find((item) => item.id === action.bookmarkId);
  const fallbackUrl =
    action.fallbackUrl && safeUrl(action.fallbackUrl)
      ? action.fallbackUrl
      : trashed?.url && safeUrl(trashed.url)
        ? trashed.url
        : undefined;
  const fallbackGroupName = groupNameById(action.groupId);

  if (trashed) {
    return {
      status: 'trashed' as const,
      message: '该书签已移入回收站，不会自动恢复。',
      fallbackUrl,
      fallbackGroupName,
    };
  }

  return {
    status: 'missing' as const,
    message: '当前页面未找到该书签，可能已移除或尚未同步最新默认书签。',
    fallbackUrl,
    fallbackGroupName,
  };
}

function resolveGroupState(announcement: Announcement) {
  const action = announcement.action;
  if (!action || action.type !== 'group') return null;
  const group = groups.value.find((item) => item.id === action.groupId);
  if (!group) return { status: 'missing' as const, message: '当前页面未找到该分类（可能已移除）。' };
  return {
    status: 'present' as const,
    label: action.label || `前往 ${group.name} 分组`,
  };
}

function closePanel(restoreFocus = false) {
  if (!props.open) return;
  emit('update:open', false);
  if (restoreFocus) {
    void nextTick(() => {
      bellButton.value?.focus();
    });
  }
}

function togglePanel() {
  if (props.open) {
    closePanel(false);
  } else {
    emit('update:open', true);
  }
}

function handleBookmarkAction(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
  closePanel(false);
  emit('locate-bookmark', announcement);
}

function handleGroupAction(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
  closePanel(false);
  emit('locate-group', announcement);
}

function handleSearchAction(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
  closePanel(false);
  emit('focus-search', announcement);
}

function handleUrlAction(announcement: Announcement, url: string) {
  markAnnouncementRead(announcement.id);
  openLink(url);
}

function handleOpenTrash(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
  closePanel(false);
  emit('open-trash', announcement);
}

function handleAck(announcement: Announcement) {
  markAnnouncementRead(announcement.id);
}

function retryLoad() {
  void refreshAnnouncements({ force: true });
}

function onOutsidePointerDown(event: PointerEvent) {
  if (!props.open) return;
  const target = event.target as HTMLElement | null;
  if (!target) return;
  if (
    panelEl.value?.contains(target) ||
    bellButton.value?.contains(target) ||
    target.classList?.contains('notice-scrim')
  ) {
    return;
  }
  closePanel(false);
}

function onWindowKeydown(event: KeyboardEvent) {
  if (!props.open || event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  closePanel(true);
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closePanel(true);
  }
}

function attachListeners() {
  window.addEventListener('pointerdown', onOutsidePointerDown, true);
  window.addEventListener('keydown', onWindowKeydown, true);
}

function detachListeners() {
  window.removeEventListener('pointerdown', onOutsidePointerDown, true);
  window.removeEventListener('keydown', onWindowKeydown, true);
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      if (props.focusedId) filter.value = 'all';
      attachListeners();
      void nextTick(() => {
        panelEl.value?.focus({ preventScroll: true });
        if (props.focusedId) {
          const itemEl = [
            ...(panelEl.value?.querySelectorAll<HTMLElement>('[data-announcement-id]') ?? []),
          ].find((el) => el.dataset.announcementId === props.focusedId);
          itemEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    } else {
      detachListeners();
    }
  },
  { immediate: true },
);

watch(
  () => props.focusedId,
  (id) => {
    if (!id || !props.open) return;
    filter.value = 'all';
    void nextTick(() => {
      const itemEl = [
        ...(panelEl.value?.querySelectorAll<HTMLElement>('[data-announcement-id]') ?? []),
      ].find((el) => el.dataset.announcementId === id);
      itemEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  },
);

onUnmounted(() => {
  detachListeners();
});
</script>

<template>
  <button
    ref="bellButton"
    type="button"
    class="icon-button notice-bell"
    :class="{ active: open, unread: unreadCount > 0 }"
    :title="bellLabel"
    :aria-label="bellLabel"
    :aria-expanded="open"
    aria-haspopup="dialog"
    aria-controls="notice-center-panel"
    @click.stop="togglePanel"
  >
    <Bell :size="22" :stroke-width="1.5" aria-hidden="true" />
  </button>

  <Teleport to="body">
    <Transition name="notice-scrim">
      <div
        v-if="open"
        class="notice-scrim"
        aria-hidden="true"
        @click.stop.prevent="closePanel(true)"
      />
    </Transition>
    <Transition name="notice-panel">
      <section
        v-if="open"
        id="notice-center-panel"
        ref="panelEl"
        class="notice-panel"
        role="dialog"
        aria-labelledby="notice-center-title"
        tabindex="-1"
        @click.stop
        @keydown="onPanelKeydown"
      >
        <div class="notice-handle" aria-hidden="true" />
        <header class="notice-header">
          <h2 id="notice-center-title">通知中心</h2>
          <div class="notice-header-actions">
            <button
              v-if="unreadCount > 0"
              type="button"
              class="notice-mark-all"
              @click="markAllAnnouncementsRead"
            >
              <CheckCheck :size="15" :stroke-width="1.8" aria-hidden="true" />
              <span>全部已读</span>
            </button>
            <button v-else type="button" class="notice-mark-all" disabled>
              <Check :size="15" :stroke-width="1.8" aria-hidden="true" />
              <span>已全部读完</span>
            </button>
            <button
              type="button"
              class="notice-close"
              aria-label="关闭通知中心"
              title="关闭"
              @click="closePanel(true)"
            >
              <X :size="18" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
        </header>

        <nav class="notice-tabs" role="tablist" aria-label="通知筛选">
          <button
            type="button"
            role="tab"
            :aria-selected="filter === 'all'"
            :class="{ selected: filter === 'all' }"
            @click="filter = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="filter === 'unread'"
            :class="{ selected: filter === 'unread' }"
            @click="filter = 'unread'"
          >
            未读<span v-if="unreadCount" class="notice-tab-count">{{ unreadCount }}</span>
          </button>
        </nav>

        <div class="notice-list">
          <template v-if="displayedItems.length">
            <article
              v-for="item in displayedItems"
              :key="item.id"
              class="notice-entry"
              :class="{ focused: focusedId === item.id, pinned: item.pinned }"
              :data-announcement-id="item.id"
            >
              <span class="notice-type-icon" :class="`category-${item.category}`" aria-hidden="true">
                <component :is="categoryIcon(item.category)" :size="17" :stroke-width="1.8" />
              </span>
              <div class="notice-body">
                <div class="notice-meta">
                  <span class="notice-category">
                    <span v-if="item.pinned" class="notice-pin-badge">
                      <Pin :size="11" :stroke-width="2.1" aria-hidden="true" />
                      置顶
                    </span>
                    {{ CATEGORY_LABELS[item.category] }}
                    <span
                      v-if="isAnnouncementUnread(item.id)"
                      class="notice-unread-dot"
                      aria-label="未读"
                    />
                  </span>
                  <time :datetime="item.startsAt">{{ formatAnnouncementDate(item.startsAt) }}</time>
                </div>
                <h3>{{ item.title }}</h3>
                <p class="notice-summary">{{ item.summary }}</p>

                <div v-if="item.impact || item.recoveryTime" class="notice-details">
                  <p v-if="item.impact">{{ item.impact }}</p>
                  <p v-if="item.recoveryTime">{{ item.recoveryTime }}</p>
                </div>

                <template v-if="item.action?.type === 'bookmark'">
                  <template v-for="bm in [resolveBookmarkState(item)]" :key="item.id">
                    <div v-if="bm?.status === 'present'" class="notice-actions">
                      <button
                        type="button"
                        class="notice-action"
                        @click="handleBookmarkAction(item)"
                      >
                        <span>{{ bm.label }}</span>
                        <ArrowRight :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                    </div>
                    <template v-else-if="bm">
                      <p class="notice-fallback-note">{{ bm.message }}</p>
                      <div class="notice-actions">
                        <button
                          v-if="bm.fallbackUrl"
                          type="button"
                          class="notice-action"
                          @click="handleUrlAction(item, bm.fallbackUrl)"
                        >
                          <span>打开原始网址</span>
                          <ExternalLink :size="14" :stroke-width="1.9" aria-hidden="true" />
                        </button>
                        <button
                          v-if="bm.status === 'trashed'"
                          type="button"
                          class="notice-action secondary"
                          @click="handleOpenTrash(item)"
                        >
                          <span>查看回收站</span>
                        </button>
                        <button
                          v-else-if="bm.fallbackGroupName"
                          type="button"
                          class="notice-action secondary"
                          @click="handleGroupAction(item)"
                        >
                          <span>前往 {{ bm.fallbackGroupName }} 分组</span>
                          <ArrowRight :size="14" :stroke-width="2" aria-hidden="true" />
                        </button>
                        <button
                          v-if="isAnnouncementUnread(item.id)"
                          type="button"
                          class="notice-action secondary"
                          @click="handleAck(item)"
                        >
                          <Check :size="14" :stroke-width="2" aria-hidden="true" />
                          <span>知道了</span>
                        </button>
                      </div>
                    </template>
                  </template>
                </template>

                <template v-else-if="item.action?.type === 'group'">
                  <template v-for="grp in [resolveGroupState(item)]" :key="item.id">
                    <div v-if="grp?.status === 'present'" class="notice-actions">
                      <button type="button" class="notice-action" @click="handleGroupAction(item)">
                        <span>{{ grp.label }}</span>
                        <ArrowRight :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                    </div>
                    <template v-else-if="grp">
                      <p class="notice-fallback-note">{{ grp.message }}</p>
                      <div v-if="isAnnouncementUnread(item.id)" class="notice-actions">
                        <button
                          type="button"
                          class="notice-action secondary"
                          @click="handleAck(item)"
                        >
                          <Check :size="14" :stroke-width="2" aria-hidden="true" />
                          <span>知道了</span>
                        </button>
                      </div>
                    </template>
                  </template>
                </template>

                <div v-else-if="item.action?.type === 'search'" class="notice-actions">
                  <button type="button" class="notice-action" @click="handleSearchAction(item)">
                    <span>{{ item.action.label || '聚焦搜索框' }}</span>
                    <ArrowRight :size="14" :stroke-width="2" aria-hidden="true" />
                  </button>
                </div>

                <div v-else-if="item.action?.type === 'url'" class="notice-actions">
                  <button
                    type="button"
                    class="notice-action"
                    @click="handleUrlAction(item, item.action.url)"
                  >
                    <span>{{ item.action.label || '查看详情' }}</span>
                    <ExternalLink :size="14" :stroke-width="1.9" aria-hidden="true" />
                  </button>
                </div>

                <div v-else-if="isAnnouncementUnread(item.id)" class="notice-actions">
                  <button type="button" class="notice-action" @click="handleAck(item)">
                    <Check :size="14" :stroke-width="2" aria-hidden="true" />
                    <span>知道了</span>
                  </button>
                </div>
              </div>
            </article>
          </template>

          <div v-else-if="filter === 'unread'" class="notice-empty">
            <CircleCheck :size="18" :stroke-width="1.8" aria-hidden="true" />
            <span>没有未读通知</span>
          </div>

          <div v-else-if="announcementsFailed" class="notice-empty vertical">
            <p>暂时无法获取最新公告，本地书签不受影响</p>
            <button
              type="button"
              class="notice-action"
              :disabled="announcementsLoading"
              @click="retryLoad"
            >
              <span>{{ announcementsLoading ? '正在获取…' : '重新获取' }}</span>
            </button>
          </div>

          <div v-else class="notice-empty">
            <CircleCheck :size="18" :stroke-width="1.8" aria-hidden="true" />
            <span>暂无有效公告</span>
          </div>
        </div>
      </section>
    </Transition>
  </Teleport>
</template>
