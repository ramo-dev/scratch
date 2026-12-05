import { create } from "zustand";

export type CalendarMonth = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

interface CalendarStore {
  month: CalendarMonth;
  year: number;
  previewNoteId: string | null;
  setMonth: (month: CalendarMonth) => void;
  setYear: (year: number) => void;
  goToPreviousMonth: () => void;
  goToNextMonth: () => void;
  openNotePreview: (noteId: string) => void;
  closeNotePreview: () => void;
}

const today = new Date();

export const useCalendarStore = create<CalendarStore>((set, get) => ({
  month: today.getMonth() as CalendarMonth,
  year: today.getFullYear(),
  previewNoteId: null,
  setMonth: (month) => set({ month }),
  setYear: (year) => set({ year }),
  goToPreviousMonth: () => {
    const { month, year } = get();
    if (month === 0) set({ month: 11, year: year - 1 });
    else set({ month: (month - 1) as CalendarMonth });
  },
  goToNextMonth: () => {
    const { month, year } = get();
    if (month === 11) set({ month: 0, year: year + 1 });
    else set({ month: (month + 1) as CalendarMonth });
  },
  openNotePreview: (noteId) => set({ previewNoteId: noteId }),
  closeNotePreview: () => set({ previewNoteId: null }),
}));
