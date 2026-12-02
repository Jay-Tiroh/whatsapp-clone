import MuteIcon from "@/assets/icons/mute.svg";
import TrashIcon from "@/assets/icons/trash.svg";
import { Conversation } from "@/features/chats/types/conversation.types";
import ThemedText from "@/shared/components/ThemedText";
import { formatTime } from "@/shared/utils/date";
import FontAwesome6 from "@expo/vector-icons/FontAwesome6";
import Fontisto from "@expo/vector-icons/Fontisto";
import Foundation from "@expo/vector-icons/Foundation";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Image } from "expo-image";
import { Href, useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { withUniwind } from "uniwind";

const StyledFontAwesome6 = withUniwind(FontAwesome6);
const StyledFontisto = withUniwind(Fontisto);
const StyledIonicons = withUniwind(Ionicons);
const StyledMaterialIcons = withUniwind(MaterialIcons);
const StyledFoundation = withUniwind(Foundation);
const StyledMuteIcon = withUniwind(MuteIcon);
const StyledTrashIcon = withUniwind(TrashIcon);
const StyledImage = withUniwind(Image);
// ...existing imports unchanged

interface ChatHeaderProps {
  title?: string;
  goBack?: () => void;
  selectionMode?: boolean;
  selectedCount?: number;
  isAllSelectedMuted?: boolean;
  onCancelSelection?: () => void;
  onUnarchive?: () => void;
  onMute?: () => void;
  onDelete?: () => void;
  conversation?: Conversation;
  isOnline?: boolean;
  isTyping?: boolean;
}

export default function ChatHeader({
  title,
  goBack,
  selectionMode = false,
  selectedCount = 0,
  isAllSelectedMuted = false,
  onCancelSelection,
  onUnarchive,
  onMute,
  onDelete,
  conversation,
  isOnline = false,
  isTyping = false,
}: ChatHeaderProps) {
  const router = useRouter();
  const canAct = Boolean(conversation?.id);
  const handleGoBack = () => {
    if (goBack) return goBack();
    // Cold-start deep link has nothing to go back to; land on the chat list.
    if (router.canGoBack()) router.back();
    else router.replace("/chats");
  };

  const goToProfile = () => {
    if (!conversation?.id) return;
    router.push(`/chats/${conversation.id}/profile`);
  };

  const goToSearch = () => {
    if (!conversation?.id) return;
    router.push(`/chats/${conversation.id}/search` as Href);
  };

  const isDirect = conversation?.type === "direct";
  const headerAvatarUrl = isDirect
    ? conversation.otherParticipant.avatarUrl
    : (conversation?.avatarUrl ?? null);
  const headerDisplayName = isDirect
    ? conversation.otherParticipant.displayName
    : (conversation?.name ?? "Unknown user");

  const statusLine = !isDirect
    ? null
    : isTyping
      ? "typing..."
      : isOnline
        ? "Online"
        : `last seen ${formatTime(conversation?.lastActivityAt ?? "")}`;

  return (
    <View className="w-full bg-primary-400 dark:bg-neutral-700 p-safe-offset-6 pb-6 gap-5 z-99">
      <View className="flex-row justify-center items-center">
        <View className="flex-row items-center gap-3">
          <Pressable className="active:opacity-70" onPress={handleGoBack}>
            <StyledIonicons
              name="chevron-back"
              size={24}
              className="text-white/90"
            />
          </Pressable>
          <Pressable
            onPress={goToProfile}
            disabled={!canAct}
            accessibilityState={{ disabled: !canAct }}
            accessibilityLabel={
              canAct ? "Open conversation profile" : "Conversation unavailable"
            }
            className="flex-row gap-4 items-center flex-1"
          >
            <View className="relative">
              <StyledImage
                source={
                  headerAvatarUrl
                    ? { uri: headerAvatarUrl }
                    : require("@/assets/images/avatar.png")
                }
                className="size-12 border-.5 border-white rounded-full bg-white"
                contentFit="cover"
                cachePolicy="memory-disk"
                style={{
                  borderWidth: 2,
                  borderColor: "hsla(0, 0%, 100%, 0.9)",
                }}
              />
              {isDirect && isOnline && (
                <View className="border-2 border-primary-400 dark:border-neutral-700 bg-green-400 size-3.5 rounded-full absolute bottom-0 right-0" />
              )}
            </View>
            <View className="gap-1">
              <ThemedText type="bodyXl" weight="bold" className="text-white/90">
                {headerDisplayName ?? "Unknown user"}
              </ThemedText>
              {statusLine && (
                <ThemedText type="bodySm" className="text-white/90">
                  {statusLine}
                </ThemedText>
              )}
            </View>
          </Pressable>
          <View className="flex-row gap-5 items-center">
            <Pressable
              className="active:opacity-70"
              onPress={goToSearch}
              disabled={!canAct}
              accessibilityState={{ disabled: !canAct }}
              accessibilityRole="button"
              accessibilityLabel="Search messages"
            >
              <StyledMaterialIcons
                name="search"
                size={24}
                className="text-white/90"
              />
            </Pressable>
            <Pressable className="active:opacity-70">
              <StyledFontAwesome6
                name="video"
                size={24}
                className="text-white/90"
              />
            </Pressable>
            <Pressable className="active:opacity-70">
              <StyledMaterialIcons
                name="call"
                size={24}
                className="text-white/90"
              />
            </Pressable>
          </View>
        </View>
      </View>

      {selectionMode && (
        // ...unchanged
        <View className="flex-row justify-between items-center">
          <View className="flex-row gap-6 items-center justify-between flex-1">
            <Pressable
              className="active:opacity-70"
              onPress={onCancelSelection}
            >
              <StyledFontisto
                name="close-a"
                size={20}
                className="text-white/90"
              />
            </Pressable>
            <Pressable className="active:opacity-70" onPress={onUnarchive}>
              <StyledMaterialIcons
                name="unarchive"
                size={24}
                className="text-white/90"
              />
            </Pressable>
            <Pressable className="active:opacity-70" onPress={onMute}>
              {isAllSelectedMuted ? (
                <StyledFoundation
                  name="volume"
                  size={24}
                  className="text-white/90"
                />
              ) : (
                <StyledMuteIcon className="text-white/90 size-6" />
              )}
            </Pressable>
            <Pressable className="active:opacity-70" onPress={onDelete}>
              <StyledTrashIcon className="text-white/90 scale-120" />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
