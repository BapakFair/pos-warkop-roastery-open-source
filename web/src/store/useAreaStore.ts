"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AssignedArea, BusinessArea } from "@/types/database";

interface AreaState {
  activeArea: BusinessArea;
  reportFilterArea: "all" | BusinessArea;
  assignedArea: AssignedArea;
  areaSwitchSeq: number;
  setActiveArea: (area: BusinessArea) => void;
  setReportFilterArea: (area: "all" | BusinessArea) => void;
  syncAssignedArea: (assigned: AssignedArea) => void;
}

export const useAreaStore = create<AreaState>()(
  persist(
    (set) => ({
      activeArea: "bar",
      reportFilterArea: "all",
      assignedArea: "all",
      areaSwitchSeq: 0,
      setActiveArea: (area) => {
        set((state) => ({
          activeArea: area,
          areaSwitchSeq: state.areaSwitchSeq + 1,
        }));
      },
      setReportFilterArea: (area) => {
        set({ reportFilterArea: area });
      },
      syncAssignedArea: (assigned) => {
        set({ assignedArea: assigned });
      },
    }),
    {
      name: "kopi-rahayu-area-storage",
    }
  )
);
