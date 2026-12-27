import { computed, ref, watch } from 'vue';
import { notify, safeUrl } from './state';

export interface AiSite {
  name: string;
  url: string;
  icon?: string;
  hidden?: boolean;
}

const defaults: AiSite[] = [
  { name: 'ChatGPT', icon: '66c0334089167773', url: 'https://chatgpt.com/' },
  { name: 'DeepSeek', icon: 'a08bdc4392659a92', url: 'https://chat.deepseek.com/' },
  { name: '豆包', icon: '299d496a768050bb', url: 'https://www.doubao.com/chat/' },
  { name: 'Kimi', icon: '061f0f97ed7a86e7', url: 'https://www.kimi.com/' },
];

const settingsKey = 'ztab:ai-services:v1';
const draftKey = 'ztab:ai-draft:v1';

function readSettings() {
  const sites: AiSite[] = [];
  let selected = '';
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}');
    if (typeof saved?.selected === 'string') selected = saved.selected;
    if (Array.isArray(saved?.sites)) {
      for (const item of saved.sites) {
        if (typeof item?.name !== 'string' || typeof item.url !== 'string' || !safeUrl(item.url)) continue;
        if (sites.some((site) => site.url === item.url)) continue;
        const site = defaults.find((entry) => entry.url === item.url) ?? { name: item.name, url: item.url };
        sites.push({ ...site, hidden: !!item.hidden });
      }
    }
  } catch {
    return { sites: defaults.map((site) => ({ ...site })), selected };
  }
  for (const site of defaults) {
    if (!sites.some((item) => item.url === site.url)) sites.push({ ...site });
  }
  if (sites.every((site) => site.hidden)) sites[0].hidden = false;
  return { sites, selected };
}

const settings = ref(readSettings());
export const aiSites = computed(() => settings.value.sites);
export const visibleSites = computed(() => aiSites.value.filter((site) => !site.hidden));
export const activeSite = computed({
  get: () => visibleSites.value.find((site) => site.url === settings.value.selected) ?? visibleSites.value[0],
  set: (site: AiSite) => { settings.value.selected = site.url; },
});
export const chatGptUrl = defaults[0].url;

watch(settings, (value) => {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(value));
  } catch {
    notify('无法保存助手偏好，本次打开期间仍可使用');
  }
}, { deep: true });

export function moveSite(source: AiSite, target: AiSite) {
  const list = aiSites.value;
  const from = list.indexOf(source);
  const to = list.indexOf(target);
  if (from < 0 || to < 0 || from === to) return;
  list.splice(to, 0, ...list.splice(from, 1));
}

function readDraft() {
  const draft = { template: '', instruction: '', body: '' };
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) || '{}');
    for (const key of Object.keys(draft) as (keyof typeof draft)[]) {
      if (typeof saved?.[key] === 'string') draft[key] = saved[key];
    }
  } catch {
    return draft;
  }
  return draft;
}

export const aiDraft = ref(readDraft());
export const draftInMemory = ref(false);
watch(aiDraft, (draft) => {
  try {
    if (draft.template || draft.body) sessionStorage.setItem(draftKey, JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey);
    draftInMemory.value = false;
  } catch {
    draftInMemory.value = true;
  }
}, { deep: true });
