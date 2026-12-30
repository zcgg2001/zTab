<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Clock3, Eraser, ExternalLink } from 'lucide-vue-next';
import { openLink, safeUrl, state } from '../../state';
import { clearRecent, recentOpened, recordRecent } from '../../widgets/recentOpened';
import WidgetWrapper from './WidgetWrapper.vue';

const props = defineProps<{ editing?: boolean }>();
const emit = defineEmits<{ edit: []; remove: [] }>();
const currentTime = ref(Date.now());
let relativeTimeTimer: ReturnType<typeof setInterval> | undefined;

const entries = computed(() =>
  recentOpened.value
    .flatMap((recent) => {
      const current = [...state.links, ...state.dock].find(
        (item) => item.id === recent.id && item.type === 'icon',
      );
      if (!current?.url || !safeUrl(current.url)) return [];
      return [{ ...current, url: current.url, openedAt: recent.openedAt }];
    })
    .slice(0, 4),
);

function openedLabel(openedAt: number) {
  const minutes = Math.max(0, Math.floor((currentTime.value - openedAt) / 60000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

onMounted(() => {
  relativeTimeTimer = setInterval(() => {
    currentTime.value = Date.now();
  }, 60_000);
});

onUnmounted(() => {
  if (relativeTimeTimer) clearInterval(relativeTimeTimer);
});
</script>

<template>
  <WidgetWrapper
    title="最近打开"
    :editing="props.editing"
    @edit="emit('edit')"
    @remove="emit('remove')"
  >
    <div class="recent-widget">
      <div class="recent-widget-heading">
        <span><Clock3 :size="16" aria-hidden="true" />最近打开</span>
        <button
          v-if="entries.length && !props.editing"
          class="recent-clear"
          aria-label="清空最近打开记录"
          title="清空记录"
          @click.stop="clearRecent"
        >
          <Eraser :size="14" />
        </button>
      </div>
      <div v-if="entries.length" class="recent-list">
        <button
          v-for="entry in entries"
          :key="entry.id"
          class="recent-entry"
          :title="`打开${entry.name} · ${entry.url}`"
          @click.stop="recordRecent(entry); openLink(entry.url)"
        >
          <img v-if="entry.src" :src="entry.src" alt="" @error.once="($event.target as HTMLImageElement).src = '/favicon.svg'" />
          <ExternalLink v-else :size="16" aria-hidden="true" />
          <span class="recent-entry-name">{{ entry.name }}</span>
          <time :datetime="new Date(entry.openedAt).toISOString()">{{
            openedLabel(entry.openedAt)
          }}</time>
        </button>
      </div>
      <div v-else class="recent-empty">
        <span>打开一个书签后，会显示在这里</span>
      </div>
    </div>
  </WidgetWrapper>
</template>
