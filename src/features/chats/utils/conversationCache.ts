import type { Conversation } from "../types/conversation.types";

export type ConversationSettings = Conversation["settings"];

type QueryEntry = readonly [readonly unknown[], unknown];

/**
 * Apply a transform to the one conversation with `id`, preserving every other
 * conversation as well as page/cursor structure.
 */
export function mapConversationById(
  old: unknown,
  id: string,
  transform: (c: Conversation) => Conversation,
): unknown {
  if (!old || typeof old !== "object") return old;

  const patchOne = (c: Conversation): Conversation =>
    c.id === id ? transform(c) : c;

  if (Array.isArray(old)) return old.map(patchOne);

  // Infinite list: { pages: [{ items, pageInfo }], pageParams }
  if ("pages" in old && Array.isArray(old.pages)) {
    return {
      ...old,
      pages: old.pages.map((page: { items?: Conversation[] }) =>
        page && Array.isArray(page.items)
          ? { ...page, items: page.items.map(patchOne) }
          : page,
      ),
    };
  }

  // Single page: { items, pageInfo }
  if ("items" in old && Array.isArray(old.items)) {
    return { ...old, items: old.items.map(patchOne) };
  }

  // Single conversation (the detail query)
  if ("id" in old && "settings" in old) {
    return patchOne(old as Conversation);
  }

  return old;
}

export function findConversation(
  old: unknown,
  id: string,
): Conversation | undefined {
  if (!old || typeof old !== "object") return undefined;

  if (Array.isArray(old)) {
    for (const item of old) {
      const found = findConversation(item, id);
      if (found) return found;
    }
    return undefined;
  }

  if ("pages" in old && Array.isArray((old as { pages?: unknown[] }).pages)) {
    for (const page of (old as { pages: unknown[] }).pages) {
      const found = findConversation(page, id);
      if (found) return found;
    }
    return undefined;
  }

  if ("items" in old && Array.isArray((old as { items?: unknown[] }).items)) {
    return findConversation((old as { items: unknown[] }).items, id);
  }

  if ("id" in old && "settings" in old) {
    const c = old as Conversation;
    return c.id === id ? c : undefined;
  }

  return undefined;
}

export function findConversationSettings(
  entries: QueryEntry[],
  id: string,
): ConversationSettings | undefined {
  for (const [, data] of entries) {
    const found = findConversation(data, id);
    if (found) return found.settings;
  }
  return undefined;
}

/** Optimistically apply `patch` to one conversation without touching others. */
export function applySettingsPatch(
  old: unknown,
  id: string,
  patch: Partial<ConversationSettings>,
): unknown {
  return mapConversationById(old, id, (c) => ({
    ...c,
    settings: { ...c.settings, ...patch },
  }));
}

/**
 * Roll back only the fields an operation changed, and only while they still
 * hold that operation's optimistic value. Later confirmed updates (to other
 * fields, other conversations, or the same field) are preserved, as is
 * pagination.
 */
export function revertSettingsPatch(
  old: unknown,
  id: string,
  patch: Partial<ConversationSettings>,
  previous: ConversationSettings,
): unknown {
  const touched = Object.keys(patch) as (keyof ConversationSettings)[];

  return mapConversationById(old, id, (c) => {
    const next: ConversationSettings = { ...c.settings };
    for (const key of touched) {
      if (next[key] === patch[key]) {
        (next as Record<string, unknown>)[key as string] = previous[key];
      }
    }
    return { ...c, settings: next };
  });
}
