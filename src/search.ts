import { computed } from 'vue';
import { visibleSites } from './ai';
import { safeUrl, state } from './state';
import type { Bookmark } from './types';
import { recentOpened } from './widgets/recentOpened';

export type SearchResult = {
  kind: 'group' | 'folder' | 'tool' | 'bookmark' | 'service' | 'address' | 'ask' | 'web';
  title: string;
  detail?: string;
  item?: Bookmark;
  url?: string;
  icon?: string;
};

const order = new Intl.Collator('zh-Hans-u-co-pinyin');
const boundaries = Array.from('阿八擦搭蛾发噶哈击喀垃妈拿哦啪七然撒他挖昔压匝');
const letters = 'abcdefghjklmnopqrstwxyz';
function initials(name: string) {
  return name.replaceAll('番茄', 'fq').replace(/\p{Script=Han}/gu, (character) => {
    let index = boundaries.length - 1;
    while (index > 0 && order.compare(character, boundaries[index]) < 0) index--;
    return letters[index];
  });
}

function address(text: string) {
  if (/[\s\\]/.test(text)) return;
  const explicit = /^https?:\/\//i.test(text);
  if (!explicit && !/^(?:[\p{L}\d-]+\.)+(?:[\p{L}]{2,}|\d{1,3})(?::\d+)?(?:[/?#]|$)/u.test(text)) return;
  try {
    const url = new URL(explicit ? text : `https://${text}`);
    if (!url.username && !url.password && url.hostname) return url.href;
  } catch {
    return;
  }
}

const entries = computed(() => {
  const linked = new Set(state.links.map((item) => item.id));
  const items = [...state.links, ...state.dock.filter((item) => !linked.has(item.id))];
  const byId = new Map(items.map((item) => [item.id, item]));
  const results: SearchResult[] = [];
  for (const item of items) {
    const parent = byId.get(item.pid || item.pageGroup || '')?.name;
    if (item.type === 'pageGroup') {
      results.push({ kind: 'group', title: item.name, item, detail: '分类' });
    } else if (item.type === 'component') {
      const folder = item.component === 'iconGroup';
      const detail = [folder ? '文件夹' : '工具', parent].filter(Boolean).join(' · ');
      results.push({ kind: folder ? 'folder' : 'tool', title: item.name, item, detail });
    } else if (item.url && safeUrl(item.url)) {
      results.push({ kind: 'bookmark', title: item.name, item, url: item.url, icon: item.src, detail: item.url });
    }
  }
  for (const site of visibleSites.value) {
    results.push({ kind: 'service', title: site.name, url: site.url, detail: 'AI 助手',
      icon: site.icon ? `/assets/reference/${site.icon}.webp` : undefined });
  }
  return results.map((result) => {
    const name = result.title.toLowerCase().replace(/\s/g, '');
    const aliases = result.item?.aliases?.toLowerCase().split(/[\s,，、]+/).filter(Boolean) ?? [];
    return { result, name, aliases, shorthand: initials(name), url: result.url?.toLowerCase() };
  });
});

export function highlightParts(label: string, term: string) {
  const needle = term.trim();
  if (!needle) return [label];
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return label.split(new RegExp(`(${escaped})`, 'gi'));
}

const usageByUrl = computed(() => {
  const usage = new Map<string, { visits: number; openedAt: number }>();
  for (const entry of recentOpened.value) {
    const previous = usage.get(entry.url);
    usage.set(entry.url, {
      visits: (previous?.visits ?? 0) + entry.visits,
      openedAt: Math.max(previous?.openedAt ?? 0, entry.openedAt),
    });
  }
  return usage;
});

export function findResults(term: string): SearchResult[] {
  if (!term) {
    return recentOpened.value.flatMap((recent) => {
      const entry = entries.value.find(({ result }) => result.kind === 'bookmark' && result.item?.id === recent.id);
      return entry ? [entry.result] : [];
    }).slice(0, 5);
  }
  const text = term.toLowerCase();
  const key = text.replace(/\s/g, '');
  const matches = entries.value.flatMap(({ result, name, aliases, shorthand, url }) => {
    const alias = aliases.find((word) => word.includes(key));
    const rank = name === key || aliases.includes(key) ? 0
      : name.startsWith(key) || aliases.some((word) => word.startsWith(key)) ? 1 : shorthand === key ? 2
      : name.includes(key) || alias ? 3 : shorthand.startsWith(key) ? 4 : shorthand.includes(key) ? 5
      : url?.includes(text) ? 6 : -1;
    if (rank < 0) return [];
    const recent = result.url ? usageByUrl.value.get(result.url) : undefined;
    const match = alias && !name.includes(key)
      ? { ...result, detail: `别名：${result.item?.aliases} · ${result.detail}` } : result;
    return [{ result: match, rank, visits: recent?.visits ?? 0, opened: recent?.openedAt ?? 0 }];
  });
  matches.sort((left, right) => left.rank - right.rank || right.visits - left.visits || right.opened - left.opened);
  const direct = address(term);
  const seen = new Set<string>();
  const results: SearchResult[] = [];
  if (direct) {
    results.push({ kind: 'address', title: '直接访问', url: direct, detail: direct });
    seen.add(direct);
  }
  for (const { result } of matches) {
    if (result.url && seen.has(result.url)) continue;
    if (result.url) seen.add(result.url);
    results.push(result);
    if (results.length === 6) break;
  }
  return results;
}
