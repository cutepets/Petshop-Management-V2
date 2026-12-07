import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PRIMARY_COLOR, normalizePrimaryColor } from '@/lib/theme-palette';

interface ThemeState {
  primaryColor: string;
  isSidebarOpen: boolean;
  setPrimaryColor: (color: string) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      primaryColor: DEFAULT_PRIMARY_COLOR,
      isSidebarOpen: false, // Plan A: default 60px collapsed icon-rail on desktop
      setPrimaryColor: (color) => set({ primaryColor: normalizePrimaryColor(color) }),
      toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
      setSidebarOpen: (open) => set({ isSidebarOpen: open }),
    }),
    {
      name: 'petshop-theme-storage',
      version: 3,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState ?? {}) as Partial<ThemeState>;
        const normalizedColor = normalizePrimaryColor(state.primaryColor);
        if (version < 2) {
          return {
            primaryColor: normalizedColor,
            isSidebarOpen: false,
          };
        }
        return {
          primaryColor: normalizedColor,
          isSidebarOpen: state.isSidebarOpen ?? false,
        } as ThemeState;
      },
    },
  ),
);
