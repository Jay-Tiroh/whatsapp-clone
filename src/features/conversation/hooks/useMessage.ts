import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";

import { once, track } from "@/core/analytics";
import { useAccountId } from "@/core/lib/queryKeys";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";

import { messageApi } from "../api/message.api";
import {
  normalizeMessageSearchQuery,
  validateMessageSearchQuery,
} from "../validation/message.validation";

import type {
  EditMessagePayload,
  MessageListQueryPayload,
  SendMessagePayload,
  SetMessageReactionPayload,
} from "../types/message.types";

export const useSendMessage = (conversationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SendMessagePayload) =>
      messageApi.send(conversationId, payload),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });

      queryClient.invalidateQueries({
        queryKey: ["conversations", "list"],
      });
    },
  });
};

export const useGetMessages = (
  conversationId: string,
  params?: Omit<MessageListQueryPayload, "cursor">,
) => {
  const accountId = useAccountId();
  return useInfiniteQuery({
    queryKey: ["messages", conversationId, "list", accountId, params],

    queryFn: ({ pageParam }) =>
      messageApi.getList(conversationId, {
        ...params,
        cursor: pageParam as string | undefined,
      }),

    enabled: Boolean(conversationId),

    staleTime: 30_000,

    initialPageParam: undefined as string | undefined,

    getNextPageParam: (lastPage) => {
      if (!lastPage.pageInfo.hasNextPage) {
        return undefined;
      }
      return lastPage.pageInfo.nextCursor ?? undefined;
    },
  });
};

export const MESSAGE_SEARCH_DEBOUNCE_MS = 300;

const countBucket = (n: number) =>
  n === 0 ? "0" : n <= 5 ? "1-5" : n <= 20 ? "6-20" : "21+";
const lengthBucket = (n: number) =>
  n <= 3 ? "3" : n <= 10 ? "4-10" : n <= 30 ? "11-30" : "31+";

export const useSearchMessages = (
  conversationId: string,
  q: string,
  params?: Omit<MessageListQueryPayload, "cursor">,
) => {
  const debouncedQuery = useDebouncedValue(
    normalizeMessageSearchQuery(q),
    MESSAGE_SEARCH_DEBOUNCE_MS,
  );

  const validation = validateMessageSearchQuery(debouncedQuery);
  const accountId = useAccountId();

  const query = useInfiniteQuery({
    queryKey: [
      "messages",
      conversationId,
      "search",
      validation.query,
      accountId,
      params,
    ],

    queryFn: ({ pageParam, signal }) =>
      messageApi.search(
        conversationId,
        {
          ...params,
          q: validation.query,
          cursor: pageParam as string | undefined,
        },
        signal,
      ),

    enabled: Boolean(conversationId) && validation.isValid,

    staleTime: 30_000,

    initialPageParam: undefined as string | undefined,

    getNextPageParam: (lastPage) => {
      if (!lastPage.pageInfo.hasNextPage) {
        return undefined;
      }
      return lastPage.pageInfo.nextCursor ?? undefined;
    },
  });

  useEffect(() => {
    if (!query.isSuccess || !validation.isValid) return;
    if (!once(`search_completed:${conversationId}:${validation.query}`)) return;
    const resultCount =
      query.data?.pages.reduce((sum, page) => sum + page.items.length, 0) ?? 0;
    track(
      "search_completed",
      {
        search_scope: "conversation",
        result_count_bucket: countBucket(resultCount),
        query_length_bucket: lengthBucket(validation.query.length),
      },
      { userId: accountId },
    );
  }, [
    query.isSuccess,
    query.data,
    validation.isValid,
    validation.query,
    conversationId,
    accountId,
  ]);

  return {
    ...query,
    /** Debounced, trimmed query that is actually sent to the API. */
    searchQuery: validation.query,
    isSearchQueryValid: validation.isValid,
    /** True while the typed value has not settled into `searchQuery` yet. */
    isDebouncing: normalizeMessageSearchQuery(q) !== debouncedQuery,
  };
};

export const useGetMessage = (conversationId: string, messageId: string) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["messages", conversationId, "detail", messageId, accountId],
    queryFn: () => messageApi.get(conversationId, messageId),
    enabled: Boolean(conversationId) && Boolean(messageId),
  });
};

export const useDeleteMessage = (conversationId: string) => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();

  return useMutation({
    mutationFn: (messageId: string) =>
      messageApi.delete(conversationId, messageId),

    onSuccess: () => {
      track(
        "message_action_completed",
        { action: "delete" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
    },
  });
};

export const useEditMessage = (conversationId: string) => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();

  return useMutation({
    mutationFn: ({
      messageId,
      payload,
    }: {
      messageId: string;
      payload: EditMessagePayload;
    }) => messageApi.edit(conversationId, messageId, payload),

    onSuccess: (updatedMessage) => {
      track(
        "message_action_completed",
        { action: "edit" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId, "detail", updatedMessage.id],
      });
    },
  });
};

export const useReactToMessage = (conversationId: string) => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();

  return useMutation({
    mutationFn: ({
      messageId,
      payload,
    }: {
      messageId: string;
      payload: SetMessageReactionPayload;
    }) => messageApi.react(conversationId, messageId, payload),

    onSuccess: () => {
      track(
        "message_action_completed",
        { action: "reaction_set" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
    },
  });
};

export const useUnreactToMessage = (conversationId: string) => {
  const queryClient = useQueryClient();
  const accountId = useAccountId();

  return useMutation({
    mutationFn: (messageId: string) =>
      messageApi.unreact(conversationId, messageId),

    onSuccess: () => {
      track(
        "message_action_completed",
        { action: "reaction_removed" },
        { userId: accountId },
      );
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
    },
  });
};

export const useClearMessages = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (conversationId: string) => messageApi.clear(conversationId),

    onSuccess: (_data, conversationId) => {
      queryClient.invalidateQueries({
        queryKey: ["messages", conversationId],
      });
      queryClient.invalidateQueries({
        queryKey: ["conversations", "detail", conversationId],
      });
    },
  });
};

export const useMarkConversationRead = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (conversationId: string) => messageApi.markRead(conversationId),

    onSuccess: (_data, conversationId) => {
      queryClient.invalidateQueries({
        queryKey: ["conversations", "detail", conversationId],
      });

      queryClient.invalidateQueries({
        queryKey: ["conversations", "list"],
      });
    },
  });
};
