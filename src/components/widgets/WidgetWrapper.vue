<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import { Pencil, RotateCw, Trash2 } from 'lucide-vue-next';
import './widgets.css';

withDefaults(
  defineProps<{
    title: string;
    editing?: boolean;
    loading?: boolean;
  }>(),
  { editing: false, loading: false },
);
const emit = defineEmits<{
  edit: [];
  remove: [];
  retry: [];
}>();

const renderKey = ref(0);
const failed = ref(false);

onErrorCaptured(() => {
  failed.value = true;
  return false;
});

function retry() {
  failed.value = false;
  renderKey.value++;
  emit('retry');
}
</script>

<template>
  <section class="ztab-widget" :aria-label="title">
    <div v-if="failed" class="ztab-widget-message" role="status">
      <span>组件暂时无法显示</span>
      <button class="ztab-widget-retry" @click="retry"><RotateCw :size="14" />重试</button>
    </div>
    <div v-else-if="loading" class="ztab-widget-skeleton" aria-label="正在加载" aria-busy="true">
      <span class="ztab-widget-skeleton-heading"></span>
      <span class="ztab-widget-skeleton-row"></span>
      <span class="ztab-widget-skeleton-row short"></span>
    </div>
    <div v-else :key="renderKey" class="ztab-widget-content">
      <slot />
    </div>
    <div v-if="editing" class="ztab-widget-actions" aria-label="组件操作">
      <button :aria-label="`编辑${title}`" title="编辑组件" @click.stop="emit('edit')">
        <Pencil :size="13" />
      </button>
      <button :aria-label="`移除${title}`" title="移除组件" @click.stop="emit('remove')">
        <Trash2 :size="13" />
      </button>
    </div>
  </section>
</template>
