import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Conversation } from "@/features/chats/types/conversation.types";
import {
    applySettingsPatch,
    findConversationSettings,
    revertSettingsPatch,
    type ConversationSettings,
} from "@/features/chats/utils/conversationCache";

function settings(overrides: Partial<ConversationSettings> = {}): ConversationSettings {
  return {
    deletedAt: null,
    archived: false,
    muted: false,
    pinned: false,
    favorited: false,
    archivedAt: null,
    mutedAt: null,
    mutedUntil: null,
    pinnedAt: null,
    favoritedAt: null,
    clearedAt: null,
    clearedThroughMessageId: null,
    ...overrides,
  };
}

function conversation(id: string, overrides: Partial<ConversationSettings> = {}): Conversation {
  return {
    id,
    type: "direct",
    latestMessage: null,
    unreadCount: 0,
    lastActivityAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    settings: settings(overrides),
    otherParticipant: { id: `u-${id}`, displayName: id, avatarUrl: null },
  };
}

type Page = { items: Conversation[]; pageInfo: { nextCursor: string | null; hasNextPage: boolean } };

function infiniteData(c1: Conversation, c2: Conversation) {
  return {
    pages: [
      {
        items: [c1, c2],
        pageInfo: { nextCursor: "cursor-2", hasNextPage: true },
      } satisfies Page,
    ],
    pageParams: [undefined as string | undefined],
  };
}

function read(data: unknown, id: string) {
  return findConversationSettings([[["conversations"], data]], id)!;
}

describe("R2: operation-specific optimistic rollback", () => {
  it("keeps a successful mute on another conversation when a pin fails", () => {
    const data = infiniteData(conversation("c1"), conversation("c2"));

    // Pin c1 (optimistic), then mute c2 (confirmed success).
    const afterPin = applySettingsPatch(data, "c1", { pinned: true });
    const afterMute = applySettingsPatch(afterPin, "c2", { muted: true });

    // The pin fails; roll back only its field using c1's previous settings.
    const reverted = revertSettingsPatch(
      afterMute,
      "c1",
      { pinned: true },
      settings(),
    );

    assert.equal(read(reverted, "c1").pinned, false, "pin rolled back");
    assert.equal(read(reverted, "c2").muted, true, "later mute preserved");
  });

  it("keeps a later same-row update when an earlier one fails", () => {
    const data = infiniteData(conversation("c1"), conversation("c2"));

    const afterPin = applySettingsPatch(data, "c1", { pinned: true });
    const afterMute = applySettingsPatch(afterPin, "c1", { muted: true });

    const reverted = revertSettingsPatch(
      afterMute,
      "c1",
      { pinned: true },
      settings(),
    );

    assert.equal(read(reverted, "c1").pinned, false, "pin rolled back");
    assert.equal(read(reverted, "c1").muted, true, "same-row mute preserved");
  });

  it("does not overwrite a field that a newer operation already changed", () => {
    const data = infiniteData(conversation("c1"), conversation("c2"));

    // A pins c1, then a newer op unpins it (confirmed). A's rollback must not
    // re-pin based on its stale optimistic value.
    const afterPin = applySettingsPatch(data, "c1", { pinned: true });
    const afterUnpin = applySettingsPatch(afterPin, "c1", { pinned: false });

    const reverted = revertSettingsPatch(
      afterUnpin,
      "c1",
      { pinned: true },
      settings({ pinned: false }),
    );

    assert.equal(read(reverted, "c1").pinned, false);
  });

  it("preserves pagination and unrelated conversations on rollback", () => {
    const data = infiniteData(conversation("c1"), conversation("c2"));
    const afterPin = applySettingsPatch(data, "c1", { pinned: true });
    const reverted = revertSettingsPatch(
      afterPin,
      "c1",
      { pinned: true },
      settings(),
    ) as typeof data;

    assert.equal(reverted.pages.length, 1);
    assert.deepEqual(reverted.pages[0].pageInfo, {
      nextCursor: "cursor-2",
      hasNextPage: true,
    });
    assert.deepEqual(reverted.pageParams, [undefined]);
    assert.equal(reverted.pages[0].items.length, 2);
  });

  it("lets a repairing refetch replace the reverted cache (failed refetch case)", () => {
    const data = infiniteData(conversation("c1"), conversation("c2"));
    const afterPin = applySettingsPatch(data, "c1", { pinned: true });
    const reverted = revertSettingsPatch(
      afterPin,
      "c1",
      { pinned: true },
      settings(),
    );

    // Server-authoritative repair.
    const repaired = infiniteData(
      conversation("c1", { pinned: false, muted: true }),
      conversation("c2", { muted: true }),
    );

    assert.equal(read(reverted, "c1").pinned, false);
    assert.equal(read(repaired, "c1").muted, true);
  });
});
