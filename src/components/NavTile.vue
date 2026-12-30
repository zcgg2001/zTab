<script setup lang="ts">
import { computed, ref } from 'vue';
import { Pencil, X } from 'lucide-vue-next';
import { childrenOf, state } from '../state';
import type { Bookmark } from '../types';
import FolderPreview from './FolderPreview.vue';
import WidgetCard from './WidgetCard.vue';
const props = defineProps<{ item: Bookmark; editing?: boolean; highlighted?: boolean }>();
const emit = defineEmits<{
  activate: [item: Bookmark];
  edit: [item: Bookmark];
  remove: [item: Bookmark];
  start: [item: Bookmark];
  hover: [event: DragEvent, item: Bookmark];
  drop: [event: DragEvent, item: Bookmark];
}>();
const size = computed(() => props.item.size || '1x1');
const loadedIcon = ref('');
const showInitial = computed(
  () => props.item.src && /^https?:\/\//i.test(props.item.src) && loadedIcon.value !== props.item.src,
);
function iconError(event: Event) {
  const image = event.target as HTMLImageElement;
  if (!showInitial.value && image.getAttribute('src') !== '/favicon.svg') image.src = '/favicon.svg';
}
const usesWidgetActions = computed(() =>
  ['recentOpened', 'intranetStatus'].includes(props.item.name_en || ''),
);
const dimensions = computed(() => size.value.split('x').map(Number));
const style = computed(() => ({
  gridColumn: `span ${dimensions.value[1]}`,
  gridRow: `span ${dimensions.value[0]}`,
  height: `${dimensions.value[0] * 97 - 17}px`,
}));
function drag(event: DragEvent) {
  if (props.editing && event.dataTransfer) {
    emit('start', props.item);
    event.dataTransfer.setData('application/x-ztab-id', props.item.id);
    event.dataTransfer.effectAllowed = 'move';
  }
}
function editOnClick(event: MouseEvent) {
  if (!props.editing || (event.target as Element).closest('.tile-edit, .tile-delete, .ztab-widget-actions')) return;
  event.preventDefault();
  event.stopPropagation();
  emit('edit', props.item);
}
</script>

<template>
  <article
    class="nav-tile"
    :class="[`tile-${size}`, { editing, 'notice-highlighted': highlighted }]"
    :style="style"
    :data-id="item.id"
    :data-name="item.name"
    :draggable="editing"
    @click.capture="editOnClick"
    @dragstart="drag"
    @dragover="emit('hover', $event, item)"
    @drop.prevent="emit('drop', $event, item)"
    @contextmenu.prevent="emit('edit', item)"
  >
    <div class="tile-surface">
      <button
        v-if="item.component === 'iconGroup'"
        class="tile-button"
        :aria-label="editing ? `编辑文件夹：${item.name}` : `打开文件夹：${item.name}`"
        @click="emit('activate', item)"
      >
        <FolderPreview :items="childrenOf(item.id)" :size="size" />
      </button>
      <WidgetCard
        v-else-if="item.type === 'component'"
        :item="item"
        :editing="editing"
        @activate="emit('activate', item)"
        @edit="emit('edit', $event)"
        @remove="emit('remove', $event)"
      />
      <button
        v-else
        class="tile-button bookmark-button"
        :aria-label="editing ? `编辑标签：${item.name}` : item.name"
        :title="item.tips || item.name"
        @click="emit('activate', item)"
      >
        <span v-if="showInitial" class="bookmark-initial" aria-hidden="true">
          {{ Array.from(item.name)[0] }}
        </span>
        <img
          :key="item.src"
          :src="item.src || '/favicon.svg'"
          alt=""
          width="60"
          height="60"
          loading="lazy"
          decoding="async"
          :style="{ background: item.bgColor || 'transparent' }"
          draggable="false"
          @load="loadedIcon = item.src || ''"
          @error="iconError"
        />
      </button>
    </div>
    <div
      v-if="state.preferences.showNames && !usesWidgetActions"
      class="tile-name"
      :title="item.name"
    >
      {{ item.name }}
    </div>
    <template v-if="editing"
      ><button
        v-if="!usesWidgetActions"
        class="tile-edit"
        :aria-label="`编辑${item.name}`"
        @click="emit('edit', item)"
      >
        <Pencil :size="12" /></button
      ><button
        v-if="!usesWidgetActions"
        class="tile-delete"
        :aria-label="`删除${item.name}`"
        @click="emit('remove', item)"
      >
        <X :size="12" /></button
    ></template>
  </article>
</template>
