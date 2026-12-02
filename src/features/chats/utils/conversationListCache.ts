import type {
    MessageDto,
} from "@/features/conversation/types/message.types";
import type { InfiniteData } from "@tanstack/react-query";

import type {
    Conversation,
    PaginatedConversations,
} from "../types/conversation.types";

const isNewer = (incoming: string, current: string | undefined): boolean => {
  if (!current) return true;
  const a = Date.parse(incoming);
  const b = Date.parse(current);
  return Number.isNaN(a) || Number.isNaN(b) ? incoming > current : a > b;
};

export const toPreview = (message: MessageDto): string => {
  if (message.text) return message.text;
  switch (message.kind) {
    case "image":
      return "📷 Photo";
    case "audio":
      return "🎤 Voice message";
    case "video":
      return "🎥 Video";
    case "document":
      return "📄 Document";
    default:
      return "";
  }
};

export function applyMessageCreated(
  old: PaginatedConversations,
  message: MessageDto,
  currentUserId: string | undefined,
  activeConversationId: string | undefined,
  processedIds?: Set<string>,
): { data: PaginatedConversations; found: boolean } {
  const index = old.items.findIndex((c) => c.id === message.conversationId);
  if (index === -1) return { data: old, found: false };

  const conversation = old.items[index];
  const latest = conversation.latestMessage;

  // Deduplicate by message identity, tracked independently of the preview so a
  // replayed older event (which never becomes `latestMessage`) is still counted
  // exactly once.
  if (processedIds?.has(message.id)) {
    return { data: old, found: true };
  }
  processedIds?.add(message.id);

  // Keep the preview-order dedupe as a fallback for callers without a set.
  if (latest?.id === message.id) {
    return { data: old, found: true };
  }

  const isOwnMessage = message.senderId === currentUserId;
  const isOpenRightNow = message.conversationId === activeConversationId;
  const countsAsUnread = !isOwnMessage && !isOpenRightNow;

  // Older/out-of-order event: it must still count toward unread, but it must
  // not replace the newest preview or move the conversation in the list.
  if (latest && !isNewer(message.createdAt, latest.createdAt)) {
    if (!countsAsUnread) return { data: old, found: true };

    const items = old.items.map((c, i) =>
      i === index ? { ...c, unreadCount: c.unreadCount + 1 } : c,
    );
    return { data: { ...old, items }, found: true };
  }

  const updated: Conversation = {
    ...conversation,
    latestMessage: {
      id: message.id,
      senderId: message.senderId,
      kind: message.kind,
      preview: toPreview(message),
      createdAt: message.createdAt,
    },
    lastActivityAt: message.createdAt,
    unreadCount: countsAsUnread
      ? conversation.unreadCount + 1
      : conversation.unreadCount,
  };

  const rest = old.items.filter((_, i) => i !== index);

  // Pinned chats stay on top. An unpinned chat goes just below the last pinned one.
  const insertAt = updated.settings.pinned
    ? 0
    : rest.map((c) => c.settings.pinned).lastIndexOf(true) + 1;

  const items = [...rest.slice(0, insertAt), updated, ...rest.slice(insertAt)];
  return { data: { ...old, items }, found: true };
}

export function applyMessageCreatedToPages(
  old: InfiniteData<PaginatedConversations>,
  message: MessageDto,
  currentUserId: string | undefined,
  activeConversationId: string | undefined,
  processedIds?: Set<string>,
): { data: InfiniteData<PaginatedConversations>; found: boolean } {
  if (old.pages.length === 0) return { data: old, found: false };

  const sizes = old.pages.map((p) => p.items.length);
  const flat: PaginatedConversations = {
    items: old.pages.flatMap((p) => p.items),
    pageInfo: old.pages[0].pageInfo,
  };

  const result = applyMessageCreated(
    flat,
    message,
    currentUserId,
    activeConversationId,
    processedIds,
  );
  if (result.data === flat) return { data: old, found: result.found };

  let offset = 0;
  const pages = old.pages.map((page, i) => {
    const items = result.data.items.slice(offset, offset + sizes[i]);
    offset += sizes[i];
    return { ...page, items };
  });

  return { data: { ...old, pages }, found: true };
}
