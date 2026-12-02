import { getSocket } from "@/core/lib/socket";
import { usePresenceStore } from "@/core/store/presenceStore";
import type {
  AckResponse,
  MessageDto,
  PresencePayload,
} from "@/features/conversation/types/message.types";
import { logger } from "@/shared/utils/logger";
import { InfiniteData, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { PaginatedConversations } from "../types/conversation.types";
import { applyMessageCreatedToPages } from "../utils/conversationListCache";

const MAX_SUBSCRIBED = 20;

export function useConversationListRealtime(
  conversationIds: string[],
  currentUserId: string | undefined,
  activeConversationId?: string,
) {
  const queryClient = useQueryClient();
  const idsRef = useRef<string[]>([]);
  // Message ids already applied per conversation, independent of preview order.
  const processedRef = useRef(new Map<string, Set<string>>());
  const setOnline = usePresenceStore((s) => s.setOnline);
  const setOffline = usePresenceStore((s) => s.setOffline);

  useEffect(() => {
    const socket = getSocket();
    const idsToSubscribe = conversationIds.slice(0, MAX_SUBSCRIBED);

    idsToSubscribe.forEach((conversationId) => {
      if (idsRef.current.includes(conversationId)) return;

      socket.emit(
        "presence.subscribe",
        { conversationId },
        (ack: AckResponse) => {
          if (!ack.ok) {
            logger.warn(
              "[chatlist] subscribe failed",
              conversationId,
              ack.error,
            );
          }
        },
      );
    });

    idsRef.current
      .filter((id) => !idsToSubscribe.includes(id))
      .forEach((conversationId) => {
        socket.emit("presence.unsubscribe", { conversationId }, () => {});
      });

    idsRef.current = idsToSubscribe;

    return () => {
      idsRef.current.forEach((conversationId) => {
        socket.emit("presence.unsubscribe", { conversationId }, () => {});
      });
      idsRef.current = [];
    };
  }, [conversationIds]);

  // A reconnect creates a new socket id, so the server forgets subscriptions.
  // Re-subscribe and refetch anything missed while offline.
  useEffect(() => {
    const socket = getSocket();
    const onReconnect = () => {
      idsRef.current.forEach((conversationId) => {
        socket.emit(
          "presence.subscribe",
          { conversationId },
          (ack: AckResponse) => {
            if (!ack.ok) {
              logger.warn("[chatlist] resubscribe failed", conversationId);
            }
          },
        );
      });
      queryClient.invalidateQueries({ queryKey: ["conversations", "list"] });
    };

    socket.on("connect", onReconnect);
    return () => {
      socket.off("connect", onReconnect);
    };
  }, [queryClient]);

  useEffect(() => {
    const socket = getSocket();

    const onMessageCreated = (message: MessageDto) => {
      let missing = false;

      let processed = processedRef.current.get(message.conversationId);
      if (!processed) {
        processed = new Set<string>();
        processedRef.current.set(message.conversationId, processed);
      }
      const processedIds = processed;

      queryClient.setQueriesData<InfiniteData<PaginatedConversations>>(
        { queryKey: ["conversations", "list"] },
        (old) => {
          if (!old) return old;
          const result = applyMessageCreatedToPages(
            old,
            message,
            currentUserId,
            activeConversationId,
            processedIds,
          );
          if (!result.found) missing = true;
          return result.data;
        },
      );
      // A brand-new chat, or one past the cached page: let the server decide.
      if (missing) {
        queryClient.invalidateQueries({ queryKey: ["conversations", "list"] });
      }
    };
    const onPresenceChanged = (presence: PresencePayload) => {
      if (presence.userId === currentUserId) return;
      if (presence.status === "online") {
        setOnline(presence.userId);
      } else {
        setOffline(presence.userId);
      }
    };

    socket.on("message.created", onMessageCreated);
    socket.on("presence.changed", onPresenceChanged);

    return () => {
      socket.off("message.created", onMessageCreated);
      socket.off("presence.changed", onPresenceChanged);
    };
  }, [queryClient, currentUserId, activeConversationId, setOnline, setOffline]);
}
