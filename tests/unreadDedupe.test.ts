import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Conversation } from "@/features/chats/types/conversation.types";
import {
  applyMessageCreated,
  applyMessageCreatedToPages,
} from "@/features/chats/utils/conversationListCache";
import type { MessageDto } from "@/features/conversation/types/message.types";

const ME = "me";
const OTHER = "other";

function message(
  id: string,
  createdAt: string,
  overrides: Partial<MessageDto> = {},
): MessageDto {
  return {
    id,
    conversationId: "c1",
    clientMessageId: `client-${id}`,
    senderId: OTHER,
    kind: "text",
    text: id,
    createdAt,
    attachments: [],
    replyToMessageId: null,
    editedAt: null,
    deletedAt: null,
    version: 1,
    reactions: [],
    ...overrides,
  } as MessageDto;
}

function conversation(): Conversation {
  return {
    id: "c1",
    type: "direct",
    latestMessage: {
      id: "m1",
      senderId: OTHER,
      kind: "text",
      preview: "m1",
      createdAt: "2026-01-01T00:00:01.000Z",
    },
    unreadCount: 0,
    lastActivityAt: "2026-01-01T00:00:01.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    settings: {} as Conversation["settings"],
    otherParticipant: { id: OTHER, displayName: OTHER, avatarUrl: null },
  } as Conversation;
}

const page = (c: Conversation) => ({
  items: [c],
  pageInfo: { nextCursor: null as string | null, hasNextPage: false },
});

describe("R5: replay-safe unread counting", () => {
  it("counts two distinct messages once each even when the older one replays", () => {
    const processed = new Set<string>();
    let data = page(conversation());

    const m3 = message("m3", "2026-01-01T00:00:03.000Z");
    const m2 = message("m2", "2026-01-01T00:00:02.000Z");

    data = applyMessageCreated(data, m3, ME, undefined, processed).data;
    data = applyMessageCreated(data, m2, ME, undefined, processed).data;
    data = applyMessageCreated(data, m2, ME, undefined, processed).data;

    assert.equal(data.items[0].unreadCount, 2);
    assert.equal(data.items[0].latestMessage?.id, "m3", "preview stays newest");
  });

  it("stays stable across reconnect replay of the same events", () => {
    const processed = new Set<string>();
    let data = page(conversation());
    const m3 = message("m3", "2026-01-01T00:00:03.000Z");
    const m2 = message("m2", "2026-01-01T00:00:02.000Z");

    for (const m of [m3, m2]) {
      data = applyMessageCreated(data, m, ME, undefined, processed).data;
    }
    // Reconnect replays both events.
    for (const m of [m3, m2]) {
      data = applyMessageCreated(data, m, ME, undefined, processed).data;
    }

    assert.equal(data.items[0].unreadCount, 2);
  });

  it("does not increment unread for the open conversation, but dedupes it", () => {
    const processed = new Set<string>();
    let data = page(conversation());
    const m3 = message("m3", "2026-01-01T00:00:03.000Z");

    data = applyMessageCreated(data, m3, ME, "c1", processed).data;
    data = applyMessageCreated(data, m3, ME, "c1", processed).data;

    assert.equal(data.items[0].unreadCount, 0);
    assert.equal(data.items[0].latestMessage?.id, "m3");
  });

  it("dedupes while preserving infinite-list pages", () => {
    const processed = new Set<string>();
    const old = {
      pages: [page(conversation())],
      pageParams: [undefined as string | undefined],
    };
    const m2 = message("m2", "2026-01-01T00:00:02.000Z");

    const first = applyMessageCreatedToPages(old, m2, ME, undefined, processed);
    const second = applyMessageCreatedToPages(
      first.data,
      m2,
      ME,
      undefined,
      processed,
    );

    assert.equal(first.found, true);
    assert.equal(second.data.pages.length, 1);
    assert.equal(second.data.pages[0].items[0].unreadCount, 1);
    assert.deepEqual(second.data.pageParams, [undefined]);
  });

  it("still counts distinct out-of-order events (corrected case preserved)", () => {
    const processed = new Set<string>();
    let data = page(conversation());

    data = applyMessageCreated(
      data,
      message("m4", "2026-01-01T00:00:04.000Z"),
      ME,
      undefined,
      processed,
    ).data;
    data = applyMessageCreated(
      data,
      message("m3", "2026-01-01T00:00:03.000Z"),
      ME,
      undefined,
      processed,
    ).data;

    assert.equal(data.items[0].unreadCount, 2);
    assert.equal(data.items[0].latestMessage?.id, "m4");
  });
});
