import type { Todo } from './types';

// A localStorage read can still be stale just after another tab releases a Web Lock.
// Different IDs must therefore never compete for the same storage key. The list in
// the navigation JSON is a mirror for backups and older versions of the app.
export function createTodoStore(root: string) {
  const key = `${root}:todos`;
  const prefix = (generation: string) => `${key}:${generation}:`;
  let previous = new Map<string, Todo>();
  let generation = '';
  let invalidated = false;
  let nextOrder = 0;

  function read() {
    const active = localStorage.getItem(key) ?? '0';
    const start = prefix(active);
    const records: { todo: Todo; order: number }[] = [];
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(start)) continue;
      const raw = localStorage.getItem(name);
      if (!raw) continue;
      const { text, done, order } = JSON.parse(raw);
      if (typeof text !== 'string' || typeof done !== 'boolean' || !Number.isFinite(order))
        throw new Error('待办记录无效');
      records.push({ todo: { id: name.slice(start.length), text, done }, order });
    }
    // All tabs must produce the same order, even for simultaneous additions.
    records.sort((a, b) => a.order - b.order || a.todo.id.localeCompare(b.todo.id, 'en'));
    generation = active;
    invalidated = false;
    nextOrder = (records.at(-1)?.order ?? -1) + 1;
    previous = new Map(records.map(({ todo }) => [todo.id, todo]));
    // Vue mutates these objects when checking a box. Keep the baseline separate.
    return records.map(({ todo }) => ({ ...todo }));
  }

  function writeList(items: Todo[], target: string) {
    const start = prefix(target);
    items.forEach(({ id, text, done }, order) => {
      localStorage.setItem(start + id, JSON.stringify({ text, done, order }));
    });
    localStorage.setItem(key, target);
  }

  function removeList(target: string) {
    const start = prefix(target);
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith(start)) localStorage.removeItem(name);
    }
  }

  return {
    invalidate(name: string | null) {
      if (invalidated || (name !== key && !name?.startsWith(prefix(generation)))) return false;
      invalidated = true;
      return true;
    },
    init(legacy: Todo[]) {
      if (!localStorage.getItem(key)) writeList(legacy, '0');
      return read();
    },
    replace(items: Todo[]) {
      // Stage an import separately so a failed write cannot replace half the list.
      const target = crypto.randomUUID();
      try {
        writeList(items, target);
      } catch (error) {
        removeList(target);
        throw error;
      }
      removeList(generation);
      return read();
    },
    sync(items: Todo[]) {
      // Bookmark migrations can flush before the todo store is initialized.
      if (!generation) return items;
      const active = localStorage.getItem(key);
      if (active !== generation) return active ? read() : items;
      const start = prefix(generation);
      const remaining = new Set(previous.keys());
      let order = nextOrder;
      let changed = false;
      for (const { id, text, done } of items) {
        remaining.delete(id);
        const old = previous.get(id);
        if (old && old.done === done && old.text === text) continue;
        changed = true;
        if (!old) {
          localStorage.setItem(start + id, JSON.stringify({ text, done, order: order++ }));
        } else {
          const raw = localStorage.getItem(start + id);
          if (raw) localStorage.setItem(start + id, JSON.stringify({ text, done, order: JSON.parse(raw).order }));
        }
      }
      for (const id of remaining) localStorage.removeItem(start + id);
      return changed || remaining.size || invalidated ? read() : items;
    },
  };
}
