<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { Eye } from 'lucide-vue-next';

const API_URL = 'https://www.qiushaocloud.top/site_counter';
const API_SIGN_SECRET_KEY = 'QIU_SHAO_CLOUD_SECRET_KEY';
const REQUEST_TIMEOUT = 8000;

type VisitStatus = 'loading' | 'ready' | 'unavailable' | 'preview';
interface CounterResponse {
  site_pv?: number;
  yesterday?: { site_pv?: number };
}

const visits = ref<number | null>(null);
const status = ref<VisitStatus>('loading');
let controller: AbortController | undefined;
let disposed = false;

// Keep request signing compatible with qiushaocloud/site-counter's ISC client protocol.
function signRequest(
  fields: Record<string, string | number | boolean>,
  secretKey: string,
  nonceTimestamp: number,
) {
  const source = Object.keys(fields)
    .sort()
    .map((key) => `${key}${fields[key]}`)
    .join('');
  let value = nonceTimestamp;

  for (const character of source) {
    const code = character.charCodeAt(0);
    const charIndex = code % secretKey.length;
    const secretCode = secretKey.charCodeAt(charIndex);
    value += code * charIndex * (secretCode + code) + (value % code);
  }

  return `${nonceTimestamp}_${value}`;
}

async function loadTodayVisits() {
  if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    status.value = 'preview';
    return;
  }

  controller?.abort();
  controller = new AbortController();
  const timeout = window.setTimeout(() => controller?.abort(), REQUEST_TIMEOUT);
  status.value = 'loading';

  const nonceTimestamp = Date.now();
  const fields: Record<string, string | number | boolean> = {
    site_host: window.location.host,
    is_incr_site: true,
    is_histroy_session: true,
    nonce_ts: nonceTimestamp,
    nonce: Math.random().toString(36).slice(2, 12),
    // The counter only needs the page path; avoid sending search terms or hash fragments.
    href: `${window.location.origin}${window.location.pathname}`,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  form.append(
    'sign',
    signRequest(fields, `${fields.site_host}${API_SIGN_SECRET_KEY}`, nonceTimestamp),
  );

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      body: form,
      credentials: 'include',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Counter service returned ${response.status}`);

    const result = (await response.json()) as CounterResponse;
    const total = Number(result.site_pv);
    const yesterday = Number(result.yesterday?.site_pv ?? 0);
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(yesterday) || total < yesterday) {
      throw new Error('Counter service returned an invalid count');
    }

    if (!disposed) {
      visits.value = total - yesterday;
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
          : '今日页面访问次数（PV）'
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
