import { create } from "zustand";

interface ActionsUIState {
  selectedJobId: string | null;
  logSearchTerm: string;
  autoRefresh: boolean;
  expandedSteps: Set<string>;
  setSelectedJob: (id: string | null) => void;
  setLogSearchTerm: (term: string) => void;
  toggleAutoRefresh: () => void;
  toggleStep: (stepId: string) => void;
  expandAllSteps: (stepIds: string[]) => void;
  collapseAllSteps: () => void;
}

export const useActionsUI = create<ActionsUIState>((set) => ({
  selectedJobId: null,
  logSearchTerm: "",
  autoRefresh: true,
  expandedSteps: new Set<string>(),
  setSelectedJob: (id) => set({ selectedJobId: id }),
  setLogSearchTerm: (term) => set({ logSearchTerm: term }),
  toggleAutoRefresh: () => set((s) => ({ autoRefresh: !s.autoRefresh })),
  toggleStep: (stepId) =>
    set((s) => {
      const next = new Set(s.expandedSteps);
      next.has(stepId) ? next.delete(stepId) : next.add(stepId);
      return { expandedSteps: next };
    }),
  expandAllSteps: (stepIds) => set({ expandedSteps: new Set(stepIds) }),
  collapseAllSteps: () => set({ expandedSteps: new Set() }),
}));
