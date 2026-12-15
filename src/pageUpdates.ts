import { onMounted, onUnmounted, watch } from 'vue';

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

  onMounted(() => {
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    navigator.serviceWorker?.addEventListener('controllerchange', check);
  });
  onUnmounted(() => {
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', check);
    document.removeEventListener('visibilitychange', check);
    navigator.serviceWorker?.removeEventListener('controllerchange', check);
  });
}
