import { storage } from "@/core/lib/storage";
import { registerResettableStore } from "@/core/store/storeRegistry";
import { create } from "zustand";
import {
    createJSONStorage,
    persist,
    type StateStorage,
} from "zustand/middleware";

const mmkvStorage: StateStorage = {
  getItem: (name) => storage.getString(name) ?? null,
  setItem: (name, value) => storage.set(name, value),
  removeItem: (name) => {
    storage.remove(name);
  },
};

type State = {
  drafts: Record<string, string>;
};

type Actions = {
  setDraft: (conversationId: string, text: string) => void;
  clearDraft: (conversationId: string) => void;
  reset: () => void;
};

/**
 * Unsent composer text, persisted per conversation so it survives navigation
 * and app restarts. Cleared with the session on logout.
 */
export const useDraftStore = create<State & Actions>()(
  persist(
    (set) => ({
      drafts: {},
      setDraft: (conversationId, text) =>
        set((s) => {
          if (!conversationId) return s;
          const trimmed = text;
          if (trimmed.length === 0) {
            if (!(conversationId in s.drafts)) return s;
            const { [conversationId]: _removed, ...rest } = s.drafts;
            return { drafts: rest };
          }
          if (s.drafts[conversationId] === trimmed) return s;
          return { drafts: { ...s.drafts, [conversationId]: trimmed } };
        }),
      clearDraft: (conversationId) =>
        set((s) => {
          if (!(conversationId in s.drafts)) return s;
          const { [conversationId]: _removed, ...rest } = s.drafts;
          return { drafts: rest };
        }),
      reset: () => set({ drafts: {} }),
    }),
    {
      name: "message-drafts",
      version: 1,
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (s) => ({ drafts: s.drafts }),
    },
  ),
);

registerResettableStore({
  reset: () => useDraftStore.getState().reset(),
});
