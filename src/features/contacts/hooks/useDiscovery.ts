import { useAccountId } from "@/core/lib/queryKeys";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { discoveryApi } from "../api/discovery.api";
import type { MatchContactsDto } from "../types/discovery.types";

export const USER_SEARCH_MIN_LENGTH = 2;

export function useSearchUsers(query: string, limit = 20) {
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const accountId = useAccountId();
  const isSearchable = debouncedQuery.length >= USER_SEARCH_MIN_LENGTH;

  return useInfiniteQuery({
    queryKey: ["discovery", "searchUsers", debouncedQuery, accountId],
    queryFn: ({ pageParam, signal }) =>
      discoveryApi.searchUsers(
        {
          q: debouncedQuery,
          limit,
          cursor: pageParam,
        },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: isSearchable,
  });
}

export function useMatchContacts() {
  return useMutation({
    mutationFn: (payload: MatchContactsDto) =>
      discoveryApi.matchContacts(payload),
  });
}
