<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { Eye } from 'lucide-vue-next';

const API_URL = 'https://countapi.mileshilliard.com/api/v1';
const COUNTER_KEY_PREFIX = 'ztab-505zc-me-daily-pv';
const REQUEST_TIMEOUT = 8000;

type VisitStatus = 'loading' | 'ready' | 'unavailable' | 'preview';
interface CounterResponse {
  key?: string;
  value?: number;
}

const visits = ref<number | null>(null);
const status = ref<VisitStatus>('loading');
let controller: AbortController | undefined;
let disposed = false;

function todayCounterKey() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '00';
  return `${COUNTER_KEY_PREFIX}-${part('year')}${part('month')}${part('day')}`;
}

async function loadTodayVisits() {
  if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    status.value = 'preview';
    return;
  }

  controller?.abort();
  const requestController = new AbortController();
  controller = requestController;
  const timeout = window.setTimeout(() => requestController.abort(), REQUEST_TIMEOUT);
  status.value = 'loading';
  const key = todayCounterKey();

  try {
    const response = await fetch(`${API_URL}/hit/${encodeURIComponent(key)}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'origin',
      signal: requestController.signal,
    });
    if (!response.ok) throw new Error(`Counter service returned ${response.status}`);

    const result = (await response.json()) as CounterResponse;
    const total = Number(result.value);
    if (result.key !== key || !Number.isSafeInteger(total) || total < 1) {
      throw new Error('Counter service returned an invalid count');
    }

    if (!disposed) {
      visits.value = total;
      status.value = 'ready';
    }
  } catch {
    if (!disposed) {
      visits.value = null;
      status.value = 'unavailable';
    }
  } finally {
    window.clearTimeout(timeout);
  }
}

onMounted(() => void loadTodayVisits());
onUnmounted(() => {
  disposed = true;
  controller?.abort();
});
</script>

<template>
  <span
    class="daily-visits"
    :class="`daily-visits-${status}`"
    :title="
      status === 'unavailable'
        ? '今日访问量暂不可用，刷新页面后重试'
        : status === 'preview'
          ? '本地预览不计入访问量'
          : '今日页面访问次数（PV），由 CountAPI 统计'
    "
    :aria-label="
      visits === null ? '今日访问量暂不可用' : `今日页面访问 ${visits.toLocaleString('zh-CN')} 次`
    "
    role="status"
    aria-live="polite"
  >
    <Eye :size="13" aria-hidden="true" />
    <span>今日访问</span>
    <strong>{{ visits === null ? '—' : visits.toLocaleString('zh-CN') }}</strong>
  </span>
</template>

<style scoped>
.daily-visits {
  display: inline-flex;
  min-height: 24px;
  align-items: center;
  gap: 5px;
  color: inherit;
  font-size: inherit;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.daily-visits > svg {
  flex: 0 0 auto;
  opacity: 0.78;
}
.daily-visits strong {
  min-width: 1ch;
  font-weight: 600;
}
.daily-visits-loading strong {
  opacity: 0.7;
}
.daily-visits-unavailable {
  opacity: 0.78;
}
</style>
