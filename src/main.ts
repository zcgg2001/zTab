import { createApp } from 'vue';
import App from './App.vue';
import { reloadOnce } from './pageUpdates';
import { initState, notify } from './state';
import './style.css';

// After a deploy, a page opened earlier can request script files that no longer exist.
// Reload once so it picks up the new version.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnce()) event.preventDefault();
});

initState()
  .catch(() => notify('默认导航加载失败，请刷新页面重试'))
  .then(() => createApp(App).mount('#app'));
