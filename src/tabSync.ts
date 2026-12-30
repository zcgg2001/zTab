import type { state } from './state';
import type { Preferences } from './types';

type Navigation = typeof state;

// All inputs contain plain JSON values from the same version of the app.
function equal(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function bookmarks(data: Navigation) {
  // Moving a bookmark to the trash changes one record, not two independent lists.
  return [
    ...data.links.map(item => ({ id: item.id, item, trashed: false })),
    ...data.trash.map(item => ({ id: item.id, item, trashed: true })),
  ];
}

/** Replay this tab's edits since its last read on top of the latest saved state. */
export function mergeNavigation(base: Navigation, local: Navigation, saved: Navigation) {
  let conflict = false;
  function choose<T>(before: T, mine: T, other: T): T {
    if (equal(mine, before)) return other;
    if (!equal(other, before) && !equal(other, mine)) conflict = true;
    return mine;
  }

  function mergeList<T extends { id: string }>(before: T[], mine: T[], other: T[]) {
    if (equal(mine, before)) return other;
    if (equal(other, before)) return mine;
    const original = new Map(before.map(entry => [entry.id, entry]));
    const pending = new Map(mine.map(entry => [entry.id, entry]));
    const result = new Map(other.map(entry => [entry.id, entry]));
    for (const id of new Set([...original.keys(), ...pending.keys()])) {
      const entry = choose(original.get(id), pending.get(id), result.get(id));
      if (entry) result.set(id, entry);
      else result.delete(id);
    }
    return [...result.values()];
  }

  const merged = { ...saved, preferences: { ...saved.preferences } };
  function mergeSetting<K extends keyof Preferences>(key: K) {
    merged.preferences[key] = choose(base.preferences[key], local.preferences[key], saved.preferences[key]);
  }
  for (const key of Object.keys(base.preferences) as (keyof Preferences)[]) mergeSetting(key);
  merged.note = choose(base.note, local.note, saved.note);
  merged.engine = choose(base.engine, local.engine, saved.engine);
  merged.timer = choose(base.timer, local.timer, saved.timer);
  merged.woodCount = local.woodCount >= base.woodCount && saved.woodCount >= base.woodCount
    ? saved.woodCount + (local.woodCount - base.woodCount)
    : choose(base.woodCount, local.woodCount, saved.woodCount);
  // Individual todo records have already been reconciled by the todo store.
  merged.todos = local.todos;
  merged.dock = mergeList(base.dock, local.dock, saved.dock);

  const rows = mergeList(bookmarks(base), bookmarks(local), bookmarks(saved));
  const folders = new Map(rows.filter(row => !row.trashed && row.item.component === 'iconGroup')
    .map(({ item }) => [item.id, item.pageGroup]));
  merged.links = [];
  merged.trash = [];
  for (const { item, trashed } of rows) {
    // A different tab may have moved or deleted the folder while we added a child.
    const group = item.pid && folders.get(item.pid);
    const entry = group && group !== item.pageGroup ? { ...item, pageGroup: group }
      : item.pid && !group && !trashed ? { ...item, pid: null } : item;
    (trashed ? merged.trash : merged.links).push(entry);
  }
  return { merged, conflict };
}
