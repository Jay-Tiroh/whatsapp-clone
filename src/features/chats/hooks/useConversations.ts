import { useAccountId } from "@/core/lib/queryKeys";
import { track } from "@/core/analytics";
import {
  assertSessionCurrent,
  getSessionGeneration,
} from "@/core/lib/sessionGeneration";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { conversationApi } from "../api/conversation.api";
import type {
  AddGroupMembersDto,
  CreateDirectConversationDto,
  CreateGroupConversationDto,
  MuteConversationDto,
  SetGroupAvatarDto,
  TransferGroupOwnershipDto,
  UpdateConversationSettingsDto,
  UpdateGroupConversationDto,
  UpdateGroupMemberRoleDto,
} from "../types/conversation.types";
import {
  applySettingsPatch,
  findConversationSettings,
  revertSettingsPatch,
  type ConversationSettings,
} from "../utils/conversationCache";

export const useCreateDirectConversation = () => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: (payload: CreateDirectConversationDto) =>
      conversationApi.createDirect(payload),
    onSuccess: () => {
      track(
        "conversation_creation_confirmed",
        { conversation_type: "direct" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({ queryKey: ["conversations", "list"] });
    },
  });
};

export const useCreateGroupConversation = () => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: (payload: CreateGroupConversationDto) =>
      conversationApi.createGroup(payload),
    onSuccess: () => {
      track(
        "conversation_creation_confirmed",
        { conversation_type: "group" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({ queryKey: ["conversations", "list"] });
    },
  });
};

export const useGetConversations = (params?: {
  limit?: number;
  archived?: boolean;
}) => {
  const accountId = useAccountId();
  return useInfiniteQuery({
    queryKey: ["conversations", "list", accountId, params],
    queryFn: ({ pageParam }) =>
      conversationApi.getList({ ...params, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.pageInfo.hasNextPage
        ? (lastPage.pageInfo.nextCursor ?? undefined)
        : undefined,
    staleTime: 1000 * 10,
  });
};

export const useGetArchivedConversations = (params?: {
  limit?: number;
  cursor?: string;
}) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["conversations", "archived", accountId, params],
    queryFn: () => conversationApi.getListArchived(params),
    staleTime: 1000 * 10,
  });
};

export const useGetFavoriteConversations = (params?: {
  limit?: number;
  cursor?: string;
  archived?: boolean;
}) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["conversations", "favorites", accountId, params],
    queryFn: () => conversationApi.getListFavorites(params),
    staleTime: 1000 * 10,
  });
};

export const useGetConversationById = (conversationId: string) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["conversations", "detail", conversationId, accountId],
    queryFn: () => conversationApi.getById(conversationId),
    enabled: !!conversationId,
  });
};

export const useDeleteGroupConversation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      conversationApi.deleteGroup(conversationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
};

export const useUpdateGroupConversation = () => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: UpdateGroupConversationDto;
    }) => conversationApi.updateGroup(conversationId, payload),
    onSuccess: (data) => {
      queryClient.setQueryData(
        ["conversations", "detail", data.id, accountId],
        data,
      );
    },
  });
};

export const useSetGroupAvatar = () => {
  return useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: SetGroupAvatarDto;
    }) => conversationApi.setGroupAvatar(conversationId, payload),
  });
};

export const useClearGroupAvatar = () => {
  return useMutation({
    mutationFn: (conversationId: string) =>
      conversationApi.clearGroupAvatar(conversationId),
  });
};

export const useAddGroupMembers = () => {
  const accountId = useAccountId();
  return useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: AddGroupMembersDto;
    }) => conversationApi.addGroupMembers(conversationId, payload),
    onSuccess: () => {
      track("group_member_added", { entry_point: "group_profile" }, { userId: accountId });
    },
  });
};

export const useRemoveGroupMember = () => {
  return useMutation({
    mutationFn: ({
      conversationId,
      memberId,
    }: {
      conversationId: string;
      memberId: string;
    }) => conversationApi.removeGroupMember(conversationId, memberId),
  });
};

export const useUpdateGroupMemberRole = () => {
  return useMutation({
    mutationFn: ({
      conversationId,
      memberId,
      payload,
    }: {
      conversationId: string;
      memberId: string;
      payload: UpdateGroupMemberRoleDto;
    }) =>
      conversationApi.updateGroupMemberRole(conversationId, memberId, payload),
  });
};

export const useTransferGroupOwnership = () => {
  return useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: TransferGroupOwnershipDto;
    }) => conversationApi.transferGroupOwnership(conversationId, payload),
  });
};

export const useLeaveGroup = () => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: (conversationId: string) =>
      conversationApi.leaveGroup(conversationId),
    onSuccess: () => {
      track("group_left", { entry_point: "group_profile" }, { userId: accountId });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
};

export const useDeleteForMe = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      conversationApi.deleteForMe(conversationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
};

export const useUpdateConversationSettings = () => {
  return useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: UpdateConversationSettingsDto;
    }) => conversationApi.updateSettings(conversationId, payload),
  });
};

function useConversationAction<TVars>(
  mutationFn: (vars: TVars) => Promise<unknown>,
  meta?: { setting: string; value: boolean },
) {
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      if (meta) {
        track(
          "conversation_setting_changed",
          { setting: meta.setting, value: meta.value },
          { userId: accountId },
        );
      }
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export const useArchiveConversation = () =>
  useConversationAction((id: string) => conversationApi.archive(id), {
    setting: "archive",
    value: true,
  });

export const useUnarchiveConversation = () =>
  useConversationAction((id: string) => conversationApi.unarchive(id), {
    setting: "archive",
    value: false,
  });

export const useFavoriteConversation = () =>
  useConversationAction((id: string) => conversationApi.favorite(id), {
    setting: "favourite",
    value: true,
  });

export const useUnfavoriteConversation = () =>
  useConversationAction((id: string) => conversationApi.unfavorite(id), {
    setting: "favourite",
    value: false,
  });

function useOptimisticSetting<TVars>(
  mutationFn: (vars: TVars) => Promise<unknown>,
  getId: (vars: TVars) => string,
  patch: Partial<ConversationSettings>,
  meta: { setting: string; value: boolean },
) {
  const queryClient = useQueryClient();
  const accountId = useAccountId();

  return useMutation({
    mutationFn,
    onMutate: async (vars: TVars) => {
      // Remember which session/account this mutation belongs to. A snapshot from
      // account A must never be restored after B has signed in.
      const generation = getSessionGeneration();
      const id = getId(vars);

      await queryClient.cancelQueries({ queryKey: ["conversations"] });

      // Query cancellation is asynchronous. The session may have changed while we
      // waited, so validate *before* any optimistic write or request dispatch.
      assertSessionCurrent(generation);

      const previousSettings = findConversationSettings(
        queryClient.getQueriesData({ queryKey: ["conversations"] }),
        id,
      );

      queryClient.setQueriesData({ queryKey: ["conversations"] }, (old) =>
        applySettingsPatch(old, id, patch),
      );

      return { id, patch, previousSettings, generation };
    },
    onSuccess: () => {
      track(
        "conversation_setting_changed",
        { setting: meta.setting, value: meta.value },
        { userId: accountId },
      );
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx || ctx.generation !== getSessionGeneration()) return;
      if (!ctx.previousSettings) return;

      const previous = ctx.previousSettings;

      // Roll back only the fields THIS operation changed, and only while they
      // still hold our optimistic value. A later confirmed update to another
      // field (or another conversation) is left intact, as is pagination.
      queryClient.setQueriesData({ queryKey: ["conversations"] }, (old) =>
        revertSettingsPatch(old, ctx.id, ctx.patch, previous),
      );
    },
    onSettled: (_data, _err, _vars, ctx) => {
      if (!ctx || ctx.generation !== getSessionGeneration()) return;
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export const usePinConversation = () =>
  useOptimisticSetting(
    (id: string) => conversationApi.pin(id),
    (id) => id,
    { pinned: true },
    { setting: "pin", value: true },
  );

export const useUnpinConversation = () =>
  useOptimisticSetting(
    (id: string) => conversationApi.unpin(id),
    (id) => id,
    { pinned: false },
    { setting: "pin", value: false },
  );
type MuteVars = { conversationId: string; payload: MuteConversationDto };

export const useMuteConversation = () =>
  useOptimisticSetting(
    ({ conversationId, payload }: MuteVars) =>
      conversationApi.mute(conversationId, payload),
    (v) => v.conversationId,
    { muted: true },
    { setting: "mute", value: true },
  );

export const useUnmuteConversation = () =>
  useOptimisticSetting(
    (id: string) => conversationApi.unmute(id),
    (id) => id,
    { muted: false },
    { setting: "mute", value: false },
  );

export const useClearConversationMessages = () => {
  return useMutation({
    mutationFn: (conversationId: string) =>
      conversationApi.clearMessages(conversationId),
  });
};

export const useInvalidateConversations = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["conversations"] });
};
