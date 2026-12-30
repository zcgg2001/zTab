import { onMounted, onUnmounted, watch } from 'vue';
import { groups, state } from './state';

// Both a failed chunk import and a new release can request a reload.
export function reloadOnce() {
  try {
    const key = 'ztab:reloaded-at';
    if (Date.now() - Number(sessionStorage.getItem(key)) < 10000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}

async function cacheNavigation(firstVisit = false) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker || !navigator.onLine) return;
  const urls = new Set(firstVisit ? ['/data/feeds.json', '/data/weather.json', '/data/announcements.json'] : []);
  for (const { src } of [...groups.value, ...state.dock, ...state.links]) {
    if (src && /^\/assets\/reference\/[\w-]+\.(?:webp|svg)$/i.test(src)) urls.add(src);
  }
  if (!firstVisit) {
    try {
      const cache = await caches.open('ztab-images');
      for (const request of await cache.keys()) urls.delete(new URL(request.url).pathname);
    } catch {
      return;
    }
  }
  if (urls.size) worker.postMessage({ type: 'CACHE_URLS', payload: { urlsToCache: [...urls] } });
}

export function usePageUpdates(busy: () => boolean) {
  if (!import.meta.env.PROD) return;
  const selector = 'script[type="module"][src]';
  const current = document.querySelector(selector)?.getAttribute('src');
  let pending = false;
  let checking = false;

  function applyWhenIdle() {
    if (pending && !busy() && !document.hidden && navigator.onLine && reloadOnce()) pending = false;
  }
  watch(busy, applyWhenIdle, { flush: 'post' });

  // Restored tabs can skip navigation entirely. Compare the hashed entry script,
  // which also changes when the bundled navigation data changes.
  async function check() {
    if (!current || checking || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const response = await fetch('/index.html', { cache: 'no-store' });
      if (!response.ok) return;
      const html = new DOMParser().parseFromString(await response.text(), 'text/html');
      const latest = html.querySelector(selector)?.getAttribute('src');
      pending = !!latest && latest !== current;
      applyWhenIdle();
    } catch {
      // Keep using the offline page until the next successful check.
    } finally {
      checking = false;
    }
  }

  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted) void check();
  }
  function onFirstControl() {
    void cacheNavigation(true);
  }
  function onReconnect() {
    void cacheNavigation();
    void check();
  }

  onMounted(() => {
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onReconnect);
    document.addEventListener('visibilitychange', check);
    if (navigator.serviceWorker && !navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange', onFirstControl, { once: true });
    }
    navigator.serviceWorker?.addEventListener('controllerchange', check);
  });
  onUnmounted(() => {
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', onReconnect);
    document.removeEventListener('visibilitychange', check);
    navigator.serviceWorker?.removeEventListener('controllerchange', onFirstControl);
    navigator.serviceWorker?.removeEventListener('controllerchange', check);
  });
}
