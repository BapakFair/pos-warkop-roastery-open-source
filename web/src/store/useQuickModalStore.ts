"use client";

import { create } from "zustand";

export type QuickModalType =
  | null
  | "add-menu"
  | "add-item"
  | "add-raw"
  | "add-stock";

interface QuickModalState {
  activeModal: QuickModalType;
  triggerSeq: number;
  openQuickModal: (modal: Exclude<QuickModalType, null>) => void;
  clearQuickModal: () => void;
}

export const useQuickModalStore = create<QuickModalState>((set) => ({
  activeModal: null,
  triggerSeq: 0,
  openQuickModal: (modal) =>
    set((state) => ({
      activeModal: modal,
      triggerSeq: state.triggerSeq + 1,
    })),
  clearQuickModal: () => set({ activeModal: null }),
}));
