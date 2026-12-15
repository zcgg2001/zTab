<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, Megaphone, X } from 'lucide-vue-next';
import type { Announcement } from '../announcements';

const props = defineProps<{
  announcement: Announcement | null;
  visible: boolean;
}>();

const emit = defineEmits<{
  action: [announcement: Announcement];
  dismiss: [announcement: Announcement];
}>();

const bannerText = computed(() => {
  const item = props.announcement;
  if (!item) return '';
  return item.bannerText || item.title;
});

const actionLabel = computed(() => {
  const item = props.announcement;
  if (!item) return '';
  if (item.action?.bannerLabel) return item.action.bannerLabel;
  switch (item.action?.type) {
    case 'bookmark':
    case 'group':
      return '去看看';
    case 'search':
      return '去试试';
    case 'url':
    case 'details':
      return '查看详情';
    default:
      return item.impact || item.recoveryTime || item.surfaces.includes('inbox') ? '查看详情' : '';
  }
});
</script>

<template>
  <Transition name="banner">
    <div
      v-if="visible && announcement"
      class="announcement-banner"
      :class="{ maintenance: announcement.category === 'maintenance' }"
      role="region"
      aria-label="站点公告"
    >
      <Megaphone :size="15" :stroke-width="1.8" class="banner-icon" aria-hidden="true" />
      <span class="banner-text" :title="bannerText">{{ bannerText }}</span>
      <button
        v-if="actionLabel"
        type="button"
        class="banner-action"
        @click="emit('action', announcement)"
      >
        <span>{{ actionLabel }}</span>
        <ArrowRight :size="14" :stroke-width="2" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="banner-close"
        aria-label="关闭公告"
        title="关闭公告"
        @click="emit('dismiss', announcement)"
      >
        <X :size="15" :stroke-width="1.9" aria-hidden="true" />
      </button>
    </div>
  </Transition>
</template>
