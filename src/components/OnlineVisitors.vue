<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { UsersRound } from 'lucide-vue-next';

const API_URL = 'https://ztab-presence.cz162111.workers.dev';
const SESSION_KEY = 'ztab-online-session:v1';
const HEARTBEAT_INTERVAL = 30_000;
const REQUEST_TIMEOUT = 8_000;
const ACTIVE_WINDOW_SECONDS = 90;

type PresenceStatus = 'loading' | 'ready' | 'unavailable' | 'preview';
interface PresenceResponse {
  count?: number;
}

const onlineCount = ref<number | null>(null);
const status = ref<PresenceStatus>('loading');
let intervalId: number | undefined;
let visibilityHandler: (() => void) | undefined;
let controller: AbortController | undefined;
let disposed = false;
let requestPending = false;

function getSessionId() {
  try {
    const stored = window.localStorage.getItem(SESSION_KEY);
    if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored;

    const id = crypto.randomUUID();
    window.localStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

async function sendHeartbeat() {
  if (disposed || requestPending) return;
  requestPending = true;
  controller?.abort();
  const requestController = new AbortController();
  controller = requestController;
  const timeout = window.setTimeout(() => requestController.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(`${API_URL}/heartbeat`, {
      method: 'POST',
      // text/plain is a CORS-safelisted content type, so browsers can send this
      // small heartbeat without a preflight request.
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ sessionId: getSessionId() }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: requestController.signal,
    });
    if (!response.ok) throw new Error(`Presence service returned ${response.status}`);

    const result = (await response.json()) as PresenceResponse;
    if (!Number.isSafeInteger(result.count) || Number(result.count) < 0) {
      throw new Error('Presence service returned an invalid count');
    }

    if (!disposed) {
      onlineCount.value = Number(result.count);
      status.value = 'ready';
    }
  } catch {
    if (!disposed) {
      onlineCount.value = null;
      status.value = 'unavailable';
    }
  } finally {
    window.clearTimeout(timeout);
    requestPending = false;
  }
}

onMounted(() => {
  if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    status.value = 'preview';
    return;
  }

  void sendHeartbeat();
  intervalId = window.setInterval(() => void sendHeartbeat(), HEARTBEAT_INTERVAL);
  visibilityHandler = () => {
    if (document.visibilityState === 'visible') void sendHeartbeat();
  };
  document.addEventListener('visibilitychange', visibilityHandler);
});

onUnmounted(() => {
  disposed = true;
  if (intervalId !== undefined) window.clearInterval(intervalId);
  if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  controller?.abort();
});
</script>

<template>
  <span
    class="online-visitors"
    :class="`online-visitors-${status}`"
    :title="
      status === 'ready'
        ? `最近 ${ACTIVE_WINDOW_SECONDS} 秒内活跃的浏览器数，同一浏览器的多个标签页计为 1`
        : status === 'unavailable'
          ? '当前在线人数暂不可用，服务恢复后会自动重试'
          : status === 'preview'
            ? '本地预览不参与在线人数统计'
            : '正在获取当前在线人数'
    "
    :aria-label="
      onlineCount === null
        ? '当前同时在线人数暂不可用'
        : `当前同时在线 ${onlineCount.toLocaleString('zh-CN')} 人`
    "
    role="status"
    aria-live="polite"
  >
    <UsersRound :size="13" aria-hidden="true" />
    <span>同时在线</span>
    <strong>{{ onlineCount === null ? '—' : onlineCount.toLocaleString('zh-CN') }}</strong>
  </span>
</template>

<style scoped>
.online-visitors {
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
.online-visitors > svg {
  flex: 0 0 auto;
  opacity: 0.78;
}
.online-visitors strong {
  min-width: 1ch;
  font-weight: 600;
}
.online-visitors-loading strong {
  opacity: 0.7;
}
.online-visitors-unavailable {
  opacity: 0.78;
}
</style>
