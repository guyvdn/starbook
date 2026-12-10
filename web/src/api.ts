import type { Space, SpaceSummary, TodoItem, TodoPatch } from './types';

export type SaveOutcome =
  | { kind: 'saved'; space: Space }
  | { kind: 'conflict'; space: Space }
  | { kind: 'error'; message: string };

export interface IconResult {
  image: string | null;
  title: string | null;
}

async function errorOf(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; detail?: string };
    return body.error ?? body.detail ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(await errorOf(response));
  return (await response.json()) as T;
}

const jsonHeaders = { 'Content-Type': 'application/json' };

function todosUrl(slug: string, id?: string): string {
  const base = `/api/spaces/${encodeURIComponent(slug)}/todos`;
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

export const api = {
  listSpaces: async () => json<SpaceSummary[]>(await fetch('/api/spaces')),

  getSpace: async (slug: string) => json<Space>(await fetch(`/api/spaces/${encodeURIComponent(slug)}`)),

  async saveSpace(space: Space): Promise<SaveOutcome> {
    try {
      const response = await fetch(`/api/spaces/${encodeURIComponent(space.slug)}`, {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(space),
      });
      if (response.ok) return { kind: 'saved', space: (await response.json()) as Space };
      if (response.status === 409) return { kind: 'conflict', space: (await response.json()) as Space };
      return { kind: 'error', message: await errorOf(response) };
    } catch (e) {
      return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
    }
  },

  createSpace: async (slug: string, name: string) =>
    json<Space>(await fetch('/api/spaces', { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ slug, name }) })),

  async deleteSpace(slug: string): Promise<void> {
    const response = await fetch(`/api/spaces/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error(await errorOf(response));
  },

  fillMissingIcons: async (slug: string) =>
    json<Space>(await fetch(`/api/spaces/${encodeURIComponent(slug)}/missing-icons`, { method: 'POST' })),

  lookupIcon: async (url: string) =>
    json<IconResult>(await fetch('/api/icons', { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ url }) })),

  searchLogos: async (query: string) =>
    (await json<{ id: string }[]>(await fetch(`/api/logos?q=${encodeURIComponent(query)}`))).map((l) => l.id),

  getTodos: async (slug: string) => json<TodoItem[]>(await fetch(todosUrl(slug))),

  addTodo: async (slug: string, text: string, urgent: boolean) =>
    json<TodoItem[]>(await fetch(todosUrl(slug), { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ text, urgent }) })),

  updateTodo: async (slug: string, id: string, patch: TodoPatch) =>
    json<TodoItem[]>(await fetch(todosUrl(slug, id), { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify(patch) })),

  deleteTodo: async (slug: string, id: string) => json<TodoItem[]>(await fetch(todosUrl(slug, id), { method: 'DELETE' })),

  uploadImage: async (image: Blob) =>
    (await json<{ image: string }>(await fetch('/api/images', { method: 'POST', body: image }))).image,
};
