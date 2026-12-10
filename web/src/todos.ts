import { api } from './api';
import { byId, el, toast } from './dom';
import type { TodoItem, TodoPatch } from './types';

/**
 * Per browser, not per space or on the server: a profile used for screen sharing keeps its list hidden, while the
 * one on the desk keeps it open.
 */
const OPEN_KEY = 'starbook.todos.open';
const SHOW_DONE_KEY = 'starbook.todos.showDone';

function load(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function store(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Private window or blocked storage: the setting just isn't remembered.
  }
}

/** Urgent first, then the rest; oldest first within each, so nothing sinks out of sight. */
export function openItems(items: TodoItem[]): TodoItem[] {
  return items
    .filter((i) => !i.doneAt)
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** Most recently done first. */
export function doneItems(items: TodoItem[]): TodoItem[] {
  return items.filter((i) => i.doneAt).sort((a, b) => Date.parse(b.doneAt!) - Date.parse(a.doneAt!));
}

/** "Today", "3d", "5w", then a date. */
function age(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return 'Today';
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
}

const SVG = 'http://www.w3.org/2000/svg';

/** Outline icons drawn on a 24-unit grid in the current text colour. */
const ICONS = {
  flag: ['M5 21V4', 'M5 4h11l-2 4.5 2 4.5H5'],
  bin: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
};

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const stamp = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * The to-do list on the right of the page. It works outside edit mode; every change goes to the server at once,
 * one request at a time, and the list the server answers with is adopted once nothing else is in flight.
 */
export function wireTodos(slug: string, initial: TodoItem[]): void {
  const toggle = byId<HTMLButtonElement>('todo-toggle');
  const count = byId('todo-count');
  const panel = byId('todo-panel');
  const form = byId<HTMLFormElement>('todo-form');
  const input = byId<HTMLInputElement>('todo-input');
  const list = byId('todo-list');
  const doneSection = byId('todo-done');
  const doneToggle = byId<HTMLButtonElement>('todo-done-toggle');
  const doneLabel = byId('todo-done-label');
  const doneList = byId('todo-done-list');

  let items = initial;
  let open = load(OPEN_KEY);
  let showDone = load(SHOW_DONE_KEY);
  let editingId: string | null = null;

  let pending = 0;
  let queue: Promise<void> = Promise.resolve();

  /** Apply `local` at once, then run `remote` after any earlier request; adopt its answer when the queue is empty. */
  const send = (local: ((items: TodoItem[]) => TodoItem[]) | null, remote: () => Promise<TodoItem[]>): void => {
    if (local) {
      items = local(items);
      render();
    }
    pending++;
    queue = queue.then(async () => {
      try {
        const answer = await remote();
        if (--pending === 0) items = answer;
      } catch (e) {
        pending--;
        toast(`To-do not saved: ${e instanceof Error ? e.message : String(e)}`);
        items = await api.getTodos(slug).catch(() => items);
      }
      if (pending === 0) render();
    });
  };

  const patch = (item: TodoItem, change: TodoPatch): void => {
    const local = { ...item };
    if (change.text !== undefined) local.text = change.text;
    if (change.urgent !== undefined) local.urgent = change.urgent;
    if (change.done !== undefined) local.doneAt = change.done ? new Date().toISOString() : null;
    send((all) => all.map((i) => (i.id === item.id ? local : i)), () => api.updateTodo(slug, item.id, change));
  };

  const remove = (item: TodoItem): void =>
    send((all) => all.filter((i) => i.id !== item.id), () => api.deleteTodo(slug, item.id));

  const setOpen = (value: boolean, focus = false): void => {
    open = value;
    store(OPEN_KEY, open);
    render();
    if (open && focus) input.focus();
  };

  const startEdit = (item: TodoItem, row: HTMLElement): void => {
    editingId = item.id;
    const field = el('input', { type: 'text', className: 'todo-edit', value: item.text, maxLength: 500, ariaLabel: 'Edit to-do' });
    let finished = false;
    const finish = (save: boolean): void => {
      if (finished) return;
      finished = true;
      editingId = null;
      const text = field.value.trim();
      if (save && text && text !== item.text) patch(item, { text });
      else render();
    };
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
    });
    field.addEventListener('blur', () => finish(true));
    row.querySelector('.todo-text')!.replaceWith(field);
    field.focus();
    field.select();
  };

  const row = (item: TodoItem): HTMLElement => {
    const done = !!item.doneAt;
    const box = el('input', { type: 'checkbox', checked: done, ariaLabel: done ? 'Mark as not done' : 'Mark as done' });
    box.addEventListener('change', () => patch(item, { done: box.checked }));

    const text = el('span', { className: 'todo-text', textContent: item.text, title: done ? '' : 'Double-click to edit' });
    const node = el(
      'li',
      {
        className: ['todo', item.urgent && !done ? 'urgent' : '', done ? 'done' : ''].filter(Boolean).join(' '),
        title: `Added ${stamp(item.createdAt)}${item.doneAt ? `\nDone ${stamp(item.doneAt)}` : ''}`,
      },
      box,
      text,
      el('span', { className: 'todo-age', textContent: age(done ? item.doneAt! : item.createdAt) }),
      el(
        'span',
        { className: 'todo-actions' },
        done
          ? null
          : el(
            'button',
            {
              type: 'button',
              className: item.urgent ? 'todo-flag on' : 'todo-flag',
              title: item.urgent ? 'Not urgent' : 'Mark urgent',
              ariaLabel: item.urgent ? 'Not urgent' : 'Mark urgent',
              ariaPressed: String(item.urgent),
              onclick: () => patch(item, { urgent: !item.urgent }),
            },
            icon('flag'),
          ),
        el('button', { type: 'button', className: 'todo-delete', title: 'Delete', ariaLabel: 'Delete', onclick: () => remove(item) }, icon('bin')),
      ),
    );
    if (!done) text.addEventListener('dblclick', () => startEdit(item, node));
    return node;
  };

  const render = (): void => {
    // A re-render would throw away the text being edited; the edit renders when it finishes.
    if (editingId) return;

    const todo = openItems(items);
    const done = doneItems(items);
    const urgent = todo.some((i) => i.urgent);

    count.hidden = todo.length === 0;
    count.textContent = String(todo.length);
    count.classList.toggle('urgent', urgent);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('active', open);
    toggle.title = `${open ? 'Hide' : 'Show'} the to-do list ( t )`;
    document.body.classList.toggle('todos-open', open);
    panel.hidden = !open;

    list.replaceChildren(...todo.map(row), ...(todo.length === 0 ? [el('li', { className: 'todo-empty', textContent: 'Nothing to do.' })] : []));

    doneSection.hidden = done.length === 0;
    doneLabel.textContent = `Completed tasks (${done.length})`;
    doneToggle.setAttribute('aria-expanded', String(showDone));
    doneList.hidden = !showDone;
    doneList.replaceChildren(...(showDone ? done.map(row) : []));
  };

  const add = (urgent: boolean): void => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    // Not shown until the server answers: an item needs its id before it can be ticked or edited.
    send(null, () => api.addTodo(slug, text, urgent));
  };

  // Enter and the + button submit the form; Shift+Enter adds the item as urgent.
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    add(false);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = '';
      input.blur();
      e.stopPropagation();
    } else if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      add(true);
    }
  });

  doneToggle.addEventListener('click', () => {
    showDone = !showDone;
    store(SHOW_DONE_KEY, showDone);
    render();
  });

  toggle.addEventListener('click', () => setOpen(!open, true));
  byId('todo-close').addEventListener('click', () => {
    setOpen(false);
    toggle.focus();
  });

  // "t" toggles the list, unless the user is typing somewhere or a dialog is open.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 't' || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    setOpen(!open, true);
  });

  // Coming back to a tab that was left open picks up changes made on another device.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || pending > 0) return;
    void api.getTodos(slug).then(
      (fresh) => {
        if (pending > 0) return;
        items = fresh;
        render();
      },
      () => undefined,
    );
  });

  render();
}
