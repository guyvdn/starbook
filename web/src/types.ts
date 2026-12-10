// Mirrors src/Starbook.Api/Model.cs.

export interface Tile {
  id: string;
  title: string;
  url: string;
  image: string | null;
}

export interface Section {
  id: string;
  title: string | null;
  tiles: Tile[];
}

export interface Tab {
  id: string;
  title: string;
  sections: Section[];
}

export interface Space {
  slug: string;
  name: string;
  version: number;
  tabs: Tab[];
  /** One of PALETTE (theme.ts); absent for the default look. */
  color?: string | null;
}

export interface SpaceSummary {
  slug: string;
  name: string;
}

export interface TodoItem {
  id: string;
  text: string;
  urgent: boolean;
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601; absent while the item is still to do. */
  doneAt?: string | null;
}

export interface TodoPatch {
  text?: string;
  urgent?: boolean;
  done?: boolean;
}

export interface StartPageData {
  space: Space;
  spaces: SpaceSummary[];
  todos: TodoItem[];
}
