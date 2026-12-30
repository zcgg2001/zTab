import { childrenOf, notify, rememberBookmarks, safeUrl, state } from './state';
import type { Bookmark } from './types';

export function siblings(group: string, parent: string | null = null) {
  return state.links
    .filter((item) => item.type !== 'pageGroup' && item.pageGroup === group && (item.pid ?? null) === parent)
    .sort((left, right) => left.sort - right.sort);
}

export function placeBookmark(item: Bookmark, group: string, parent: string | null) {
  if (item.pageGroup === group && (item.pid ?? null) === parent) return;
  item.sort = (siblings(group, parent).at(-1)?.sort ?? -1) + 1;
  item.pageGroup = group;
  item.pid = parent;
  if (item.component === 'iconGroup') {
    for (const child of [...childrenOf(item.id), ...state.trash.filter((entry) => entry.pid === item.id)]) {
      child.pageGroup = group;
    }
  }
}

export function reorder(item: Bookmark, target: Bookmark, after: boolean) {
  if (!target.pageGroup || item.id === target.id) return;
  const items = siblings(target.pageGroup, target.pid);
  const original = items.indexOf(item);
  if (original >= 0) items.splice(original, 1);
  const index = items.indexOf(target);
  if (index < 0 || original === index + Number(after)) return;
  items.splice(index + Number(after), 0, item);
  rememberBookmarks();
  placeBookmark(item, target.pageGroup, target.pid ?? null);
  items.forEach((entry, position) => { entry.sort = position; });
  notify('顺序已更新', true);
}

export type DropMode = 'before' | 'after' | 'folder' | 'group';

function website(item: Bookmark) {
  return item.type === 'icon' && safeUrl(item.url || '');
}

export function dropMode(source: Bookmark, target: Bookmark, event: DragEvent): DropMode | undefined {
  if (source.id === target.id || source.pid || target.pid || source.type === 'pageGroup') return;
  if (target.type === 'pageGroup') return target.id !== source.pageGroup ? 'group' : undefined;
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const fraction = (event.clientX - bounds.left) / bounds.width;
  if (fraction > 0.25 && fraction < 0.75 && website(source) && (website(target) || target.component === 'iconGroup')) {
    return 'folder';
  }
  return fraction < 0.5 ? 'before' : 'after';
}

export function dropBookmark(source: Bookmark, target: Bookmark, mode: DropMode) {
  if (mode === 'group') {
    rememberBookmarks();
    placeBookmark(source, target.id, null);
    notify(`已移至「${target.name}」`, true);
    return;
  }
  if (mode !== 'folder') return reorder(source, target, mode === 'after');
  const group = target.pageGroup;
  if (!group) return;
  rememberBookmarks();
  if (target.component === 'iconGroup') {
    placeBookmark(source, group, target.id);
    notify(`已放入「${target.name}」`, true);
    return;
  }
  const id = crypto.randomUUID();
  state.links.push({
    id, name: '新文件夹', component: 'iconGroup', type: 'component', size: '1x1',
    sort: target.sort, pageGroup: group, pid: null,
  });
  placeBookmark(target, group, id);
  placeBookmark(source, group, id);
  notify('已合并为新文件夹', true);
}
