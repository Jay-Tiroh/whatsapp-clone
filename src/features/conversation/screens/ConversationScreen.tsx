import Bg from "@/assets/images/bg.svg";
import { track } from "@/core/analytics";
import { useAuthStore } from "@/features/auth";
import { useConversationScreenLogic } from "@/features/conversation/hooks/useConversationScreenLogic";
import ChatLayoutWrapper from "@/shared/components/ChatLayoutWrapper";
import ThemedButton from "@/shared/components/ThemedButton";
import ThemedText from "@/shared/components/ThemedText";
import { getErrorMessage } from "@/shared/utils/errors";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { withUniwind } from "uniwind";

import ChatHeader from "../components/ChatHeader";
import MessageInputBar from "../components/MessageInputBar";
import MessageList from "../components/MessageList";

const StyledBg = withUniwind(Bg);

export default function ConversationScreen() {
  const { conversationId } = useLocalSearchParams<{
    conversationId: string;
  }>();
  const router = useRouter();
  const isFocused = useIsFocused();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const openedRef = useRef<string | null>(null);

  const {
    conversation,
    isConversationLoading,
    isConversationError,
    conversationError,
    refetchConversation,
    messages,
    isOtherUserOnline,
    isOtherUserTyping,
    otherUserReceipt,
    handleSend,
    retrySend,
    sendImage,
    discard,
    startTyping,
    stopTyping,
    refreshing,
    onRefresh,
    onLoadMore,
    isGroupConversation,
    isFetchingNextPage,
  } = useConversationScreenLogic(conversationId);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/chats");
  };

  // A resolved conversation visible in the foreground is one visit; returning
  // after blur is a new visit.
  useEffect(() => {
    if (!isFocused) {
      openedRef.current = null;
      return;
    }
    if (!conversation || openedRef.current === conversation.id) return;
    openedRef.current = conversation.id;
    track(
      "conversation_opened",
      { conversation_type: conversation.type },
      { userId: currentUserId },
    );
  }, [isFocused, conversation, currentUserId]);

  // Do not let a loading/forbidden/missing conversation masquerade as a chat:
  // surface a recoverable state before enabling room actions.
  if (!conversation) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8 gap-4">
        {isConversationLoading ? (
          <>
            <ActivityIndicator size="large" />
            <ThemedText color="muted">Loading conversation…</ThemedText>
          </>
        ) : (
          <>
            <ThemedText type="bodyLg" weight="bold" className="text-center">
              This conversation isn't available
            </ThemedText>
            <ThemedText color="muted" type="bodySm" className="text-center">
              {isConversationError
                ? getErrorMessage(
                    conversationError,
                    "Unable to open this chat.",
                  )
                : "You may not have access to this chat, or it may no longer exist."}
            </ThemedText>
            <View className="flex-row gap-3 mt-2">
              <ThemedButton
                label="Go back"
                variant="secondary"
                onPress={goBack}
              />
              <ThemedButton
                label="Try again"
                onPress={() => refetchConversation()}
              />
            </View>
          </>
        )}
      </View>
    );
  }

  return (
    <View
      className="flex-1 items-center bg-transparent relative w-full"
      style={StyleSheet.absoluteFill}
    >
      <StyledBg
        className="absolute top-0 left-0 right-0 bottom-0 flex-1 w-full h-full dark:text-neutral-700 text-primary-100 bg-primary-50 dark:bg-neutral-900"
        style={StyleSheet.absoluteFill}
        preserveAspectRatio="xMidYMid slice"
      />

      <ChatLayoutWrapper
        bottomInputClassName="bg-transparent"
        bottomInput={
          <MessageInputBar
            conversationId={conversationId}
            onSend={handleSend}
            onSendImage={sendImage}
            onTypingStart={startTyping}
            onTypingStop={stopTyping}
          />
        }
      >
        <View
          className="flex-1 items-center relative"
          style={StyleSheet.absoluteFill}
        >
          <ChatHeader
            conversation={conversation}
            isOnline={isOtherUserOnline}
            isTyping={isOtherUserTyping}
          />

          <View className="flex-1 w-full bg-transparent px-safe-offset-5 pb-5">
            <MessageList
              conversationId={conversationId}
              messages={messages}
              otherUserReceipt={otherUserReceipt}
              refreshing={refreshing}
              onRefresh={onRefresh}
              onStartReached={onLoadMore}
              isFetchingOlder={isFetchingNextPage}
              onRetry={retrySend}
              onDiscard={discard}
              isGroupConversation={isGroupConversation}
              conversation={conversation}
            />
          </View>
        </View>
      </ChatLayoutWrapper>
    </View>
  );
}
