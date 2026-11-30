import { createApp } from 'vue';
import App from './App.vue';
import { initState, notify } from './state';
import './style.css';

// After a deploy, a page opened earlier can request script files that no longer exist.
// Reload once so it picks up the new version.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('ztab:reloaded-at') || 0);
    if (Date.now() - last < 10000) return;
    sessionStorage.setItem('ztab:reloaded-at', String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});

initState()
  .catch(() => notify('默认导航加载失败，请刷新页面重试'))
  .then(() => createApp(App).mount('#app'));
