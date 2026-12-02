import { useSheetStore } from "@/core/store/sheetStore";
import { useCreateGroupConversation } from "@/features/chats/hooks/useConversations";
import { useMatchedContacts } from "@/features/contacts";
import { ContactMatch } from "@/features/contacts/types/discovery.types";
import Header from "@/features/folder/components/FolderSheetHeader";
import SearchBar from "@/shared/components/Searchbar";
import Spacer from "@/shared/components/Spacer";
import ThemedButton from "@/shared/components/ThemedButton";
import ThemedText from "@/shared/components/ThemedText";
import { showErrorToast } from "@/shared/hooks/showToast";
import { getErrorMessage } from "@/shared/utils/errors";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { withUniwind } from "uniwind";

const StyledScrollView = withUniwind(ScrollView);
const StyledImage = withUniwind(Image);
const StyledIonicons = withUniwind(Ionicons);

type Props = {
  /** Group name from step 1. The sheet is reused by the folder flow too. */
  groupName?: string;
  /** Retained from step 1; the create-group contract has no description field. */
  description?: string;
};

export default function AddParticipants({ groupName, description }: Props) {
  const [query, setQuery] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { matches, isLoading: matchesLoading } = useMatchedContacts();
  const { mutate: createGroup, isPending } = useCreateGroupConversation();
  const closeSheet = useSheetStore((state) => state.closeSheet);
  const router = useRouter();

  const toggle = (userId: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const valid = matches.filter((m) => m?.user?.id);
    if (!q) return valid;
    return valid.filter((m) => m?.user?.displayName?.toLowerCase().includes(q));
  }, [matches, query]);

  const canCreate = Boolean(groupName?.trim()) && selected.size > 0;

  const handleCreate = () => {
    if (!canCreate || isPending) return;
    createGroup(
      {
        name: groupName!.trim(),
        participantIds: [...selected],
      },
      {
        onSuccess: (conversation) => {
          closeSheet();
          router.replace(`/chats/${conversation.id}`);
        },
        onError: (error) =>
          showErrorToast({
            title: "Couldn't create group",
            message: getErrorMessage(error, "Please try again."),
          }),
      },
    );
  };

  return (
    <>
      <Header title="Add Participants" stage={2} />
      {groupName ? (
        <View className="px-6 pt-4">
          <ThemedText weight="bold">{groupName}</ThemedText>
          {description ? (
            <ThemedText color="muted" type="bodySm">
              {description}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
      <View className="px-6 pt-6 pb-8">
        <SearchBar
          placeholder="Search people"
          value={query}
          onChangeText={setQuery}
          variant="sheet"
        />
      </View>
      <StyledScrollView
        nestedScrollEnabled
        contentContainerClassName="pb-2 flex-row flex-wrap gap-4 px-6 justify-between items-center"
        className="h-[63%]"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {matchesLoading && filtered.length === 0 ? (
          <ThemedText color="muted" className="px-1 py-4">
            Finding your contacts…
          </ThemedText>
        ) : filtered.length === 0 ? (
          <ThemedText color="muted" className="px-1 py-4">
            No contacts found
          </ThemedText>
        ) : (
          filtered.map((contact) => (
            <Person
              key={contact.user.id}
              contact={contact}
              selected={selected.has(contact.user.id)}
              onToggle={() => toggle(contact.user.id)}
            />
          ))
        )}
      </StyledScrollView>
      <Spacer size={selected.size > 0 ? 16 : 30} />
      {selected.size > 0 ? (
        <ThemedText color="muted" type="bodySm" className="text-center pb-3">
          {selected.size} selected
        </ThemedText>
      ) : null}
      <View className="px-6 ">
        <ThemedButton
          label="Create Group"
          onPress={handleCreate}
          disabled={!canCreate}
          isLoading={isPending}
        />
      </View>
    </>
  );
}

const Person = ({
  contact,
  selected,
  onToggle,
}: {
  contact: ContactMatch;
  selected: boolean;
  onToggle: () => void;
}) => {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${selected ? "Deselect" : "Select"} ${contact.user.displayName ?? "contact"}`}
      className="items-center gap-2 w-[20%]"
    >
      <View className="relative">
        <StyledImage
          source={
            contact.user.avatarUrl
              ? { uri: contact.user.avatarUrl }
              : require("@/assets/images/avatar.png")
          }
          className={`w-14 h-14 rounded-full ${selected ? "border-2 border-primary-400" : ""}`}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
        {selected && (
          <View className="absolute -bottom-0.5 -right-0.5 size-5 rounded-full bg-primary-400 true-center border border-white">
            <StyledIonicons name="checkmark" size={12} className="text-white" />
          </View>
        )}
      </View>
      <ThemedText
        numberOfLines={1}
        ellipsizeMode="tail"
      >{`${contact.user.displayName}`}</ThemedText>
    </Pressable>
  );
};
