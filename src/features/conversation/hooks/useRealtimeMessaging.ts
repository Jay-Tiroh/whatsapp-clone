import {
  subscribeToConversation,
  unsubscribeFromConversation,
} from "@/core/lib/conversationSubscription";
import { getSocket } from "@/core/lib/socket";
import { usePresenceStore } from "@/core/store/presenceStore";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

import { getErrorMessage } from "@/shared/utils/errors";
import { logger } from "@/shared/utils/logger";
import type {
  AckResponse,
  MessageDto,
  Options,
  PresencePayload,
  ReceiptPayload,
  TypingPayload,
} from "../types/message.types";

export function useRealtimeMessaging({
  conversationId,
  onMessageCreated,
  onMessageUpdated,
  onReceiptDelivered,
  onReceiptRead,
  onPresenceChanged,
  onTypingStarted,
  onTypingStopped,
}: Options) {
  const setOnline = usePresenceStore((s) => s.setOnline);
  const setOffline = usePresenceStore((s) => s.setOffline);
  const queryClient = useQueryClient();

  const handlers = useRef({
    onMessageCreated,
    onMessageUpdated,
    onReceiptDelivered,
    onReceiptRead,
    onPresenceChanged,
    onTypingStarted,
    onTypingStopped,
  });

  useEffect(() => {
    handlers.current = {
      onMessageCreated,
      onMessageUpdated,
      onReceiptDelivered,
      onReceiptRead,
      onPresenceChanged,
      onTypingStarted,
      onTypingStopped,
    };
  }, [
    onMessageCreated,
    onMessageUpdated,
    onReceiptDelivered,
    onReceiptRead,
    onPresenceChanged,
    onTypingStarted,
    onTypingStopped,
  ]);

  useEffect(() => {
    if (!conversationId) {
      return;
    }

    const socket = getSocket();

    const debugListener = (event: string, ...args: unknown[]) => {};
    socket.onAny(debugListener);

    const onMessageCreatedEvent = (message: MessageDto) => {
      if (message.conversationId !== conversationId) return;
      handlers.current.onMessageCreated?.(message);
    };

    const onMessageUpdatedEvent = (message: MessageDto) => {
      if (message.conversationId !== conversationId) return;
      handlers.current.onMessageUpdated?.(message);
    };

    const onReceiptDeliveredEvent = (receipt: ReceiptPayload) => {
      if (receipt.conversationId !== conversationId) return;
      handlers.current.onReceiptDelivered?.(receipt);
    };

    const onReceiptReadEvent = (receipt: ReceiptPayload) => {
      if (receipt.conversationId !== conversationId) return;
      handlers.current.onReceiptRead?.(receipt);
    };

    const onPresenceChangedEvent = (presence: PresencePayload) => {
      if (presence.conversationId !== conversationId) return;

      if (presence.status === "online") {
        setOnline(presence.userId);
      } else {
        setOffline(presence.userId);
      }

      handlers.current.onPresenceChanged?.(presence);
    };

    const onTypingStartedEvent = (typing: TypingPayload) => {
      if (typing.conversationId !== conversationId) return;
      handlers.current.onTypingStarted?.(typing);
    };

    const onTypingStoppedEvent = (typing: TypingPayload) => {
      if (typing.conversationId !== conversationId) return;
      handlers.current.onTypingStopped?.(typing);
    };

    socket.on("message.created", onMessageCreatedEvent);
    socket.on("message.updated", onMessageUpdatedEvent);
    socket.on("message.deleted", onMessageUpdatedEvent);
    socket.on("receipt.delivered", onReceiptDeliveredEvent);
    socket.on("receipt.read", onReceiptReadEvent);
    socket.on("presence.changed", onPresenceChangedEvent);
    socket.on("typing.started", onTypingStartedEvent);
    socket.on("typing.stopped", onTypingStoppedEvent);

    // Restore the subscription after a reconnect and catch up on anything
    // created while the socket was down.
    const onReconnect = () => {
      subscribeToConversation(conversationId);
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    };

    socket.on("connect", onReconnect);
    subscribeToConversation(conversationId);

    return () => {
      socket.off("message.created", onMessageCreatedEvent);
      socket.off("message.updated", onMessageUpdatedEvent);
      socket.off("message.deleted", onMessageUpdatedEvent);
      socket.off("receipt.delivered", onReceiptDeliveredEvent);
      socket.off("receipt.read", onReceiptReadEvent);
      socket.off("presence.changed", onPresenceChangedEvent);
      socket.off("typing.started", onTypingStartedEvent);
      socket.off("typing.stopped", onTypingStoppedEvent);
      socket.offAny(debugListener);
      socket.off("connect", onReconnect);

      unsubscribeFromConversation(conversationId);
    };
  }, [conversationId, setOnline, setOffline, queryClient]);

  const startTyping = useCallback(() => {
    if (!conversationId) return;
    const socket = getSocket();
    if (!socket.connected) {
      logger.warn("[realtime] cannot start typing - socket disconnected");
      return;
    }
    socket.emit("typing.start", { conversationId }, (ack: AckResponse) => {
      if (!ack.ok)
        logger.warn(
          "[realtime] typing.start failed:",
          getErrorMessage(ack.error),
        );
    });
  }, [conversationId]);

  const stopTyping = useCallback(() => {
    if (!conversationId) return;
    const socket = getSocket();
    if (!socket.connected) return;
    socket.emit("typing.stop", { conversationId }, (ack: AckResponse) => {
      if (!ack.ok)
        logger.warn(
          "[realtime] typing.stop failed:",
          getErrorMessage(ack.error),
        );
    });
  }, [conversationId]);

  return { startTyping, stopTyping };
}
