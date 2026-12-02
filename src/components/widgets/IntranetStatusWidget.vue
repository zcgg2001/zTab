<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { Check, CircleAlert, Globe2, LoaderCircle, RefreshCw } from 'lucide-vue-next';
import { safeUrl, state } from '../../state';
import WidgetWrapper from './WidgetWrapper.vue';

const INTRANET_GROUP_ID = 'FE325EEB-09E3-4457-B7C2-052BD7A4A75B';
const REFRESH_INTERVAL = 5 * 60 * 1000;
const REQUEST_TIMEOUT = 7000;

type ServiceStatus = 'checking' | 'responded' | 'unreachable';
interface ServiceResult {
  status: ServiceStatus;
  checkedAt?: number;
}

const props = defineProps<{ editing?: boolean }>();
const emit = defineEmits<{ edit: []; remove: [] }>();
const statuses = reactive(new Map<string, ServiceResult>());
const loading = ref(true);
const refreshing = ref(false);
const lastCheckedAt = ref(0);

const services = computed(() =>
  state.links
    .filter(
      (item) =>
        item.pageGroup === INTRANET_GROUP_ID &&
        !item.pid &&
        item.type === 'icon' &&
        safeUrl(item.url || ''),
    )
    .sort((a, b) => a.sort - b.sort),
);
const serviceSignature = computed(() =>
  services.value.map((service) => `${service.id}:${service.url}`).join('|'),
);

let refreshTimer: ReturnType<typeof setInterval> | undefined;
let refreshedAt = 0;
let mounted = false;

async function probe(url: string): Promise<'responded' | 'unreachable'> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    // Opaque cross-origin responses hide HTTP status. A completed request confirms reachability,
    // not whether the application returned a successful or healthy response.
    return response.type === 'opaque' || response.status > 0 ? 'responded' : 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshAll() {
  if (refreshing.value) return;
  refreshing.value = true;
  refreshedAt = Date.now();
  const currentServices = [...services.value];
  for (const service of currentServices) statuses.set(service.id, { status: 'checking' });
  try {
    await Promise.all(
      currentServices.map(async (service) => {
        const status = await probe(service.url!);
        statuses.set(service.id, { status, checkedAt: Date.now() });
      }),
    );
    lastCheckedAt.value = Date.now();
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function checkedLabel(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function onVisibilityChange() {
  if (
    document.visibilityState === 'visible' &&
    Date.now() - refreshedAt >= REFRESH_INTERVAL
  ) {
    void refreshAll();
  }
}

watch(
  serviceSignature,
  () => {
    if (mounted) void refreshAll();
  },
);

onMounted(() => {
  mounted = true;
  void refreshAll();
  refreshTimer = setInterval(() => {
    if (document.visibilityState === 'visible') void refreshAll();
  }, REFRESH_INTERVAL);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onUnmounted(() => {
  mounted = false;
  if (refreshTimer) clearInterval(refreshTimer);
  document.removeEventListener('visibilitychange', onVisibilityChange);
});
</script>

<template>
  <WidgetWrapper
    title="内网服务状态"
    :editing="props.editing"
    :loading="loading"
    @edit="emit('edit')"
    @remove="emit('remove')"
    @retry="refreshAll"
  >
    <template #loading>
      <div class="status-skeleton" aria-label="正在检查内网服务" aria-busy="true">
        <span v-for="index in 6" :key="index"></span>
      </div>
    </template>
    <div class="intranet-status-widget">
      <header class="status-widget-heading">
        <span><Globe2 :size="16" aria-hidden="true" />内网服务状态</span>
        <button
          class="status-refresh"
          :class="{ spinning: refreshing }"
          :disabled="refreshing"
          aria-label="刷新内网服务状态"
          title="立即刷新"
          @click.stop="refreshAll"
        >
          <RefreshCw :size="14" />
        </button>
      </header>
      <div v-if="services.length" class="status-service-grid">
        <div v-for="service in services" :key="service.id" class="status-service">
          <img v-if="service.src" :src="service.src" alt="" />
          <Globe2 v-else :size="18" aria-hidden="true" />
          <span class="status-service-name" :title="service.name">{{ service.name }}</span>
          <span
            class="status-service-state"
            :class="`ztab-status-${statuses.get(service.id)?.status || 'checking'}`"
          >
            <LoaderCircle
              v-if="statuses.get(service.id)?.status === 'checking'"
              :size="12"
              class="status-loader"
              aria-hidden="true"
            />
            <Check
              v-else-if="statuses.get(service.id)?.status === 'responded'"
              :size="12"
              aria-hidden="true"
            />
            <CircleAlert v-else :size="12" aria-hidden="true" />
            {{
              statuses.get(service.id)?.status === 'responded'
                ? '已响应'
                : statuses.get(service.id)?.status === 'unreachable'
                  ? '无响应'
                  : '检测中'
            }}
          </span>
        </div>
      </div>
      <div v-else class="status-empty">还没有可检测的内网服务</div>
      <footer class="status-widget-footer">
        连通性检测，不代表应用内部状态<template v-if="lastCheckedAt">
          · {{ checkedLabel(lastCheckedAt) }}</template
        >
      </footer>
    </div>
  </WidgetWrapper>
</template>
