import { create } from "zustand";
import type {
  AppScreen,
  AuthSession,
  BusinessConfig,
  BusinessTypeCode,
  LanguageCode,
  ThemeMode,
} from "@/types";
import { getProfileMeta } from "@/lib/profiles";

interface AppStoreState {
  isInitialized: boolean;
  isLocked: boolean;
  theme: ThemeMode;
  language: LanguageCode;
  activeScreen: AppScreen;
  fullScreenCashier: boolean;
  business: BusinessConfig | null;
  enabledFeatures: string[];
  session: AuthSession | null;
  setInitialized: (v: boolean) => void;
  setBusiness: (b: BusinessConfig, features?: string[]) => void;
  switchProfile: (code: BusinessTypeCode) => void;
  toggleFeature: (key: string) => void;
  setSession: (s: AuthSession | null) => void;
  setLocked: (v: boolean) => void;
  setTheme: (t: ThemeMode) => void;
  setLanguage: (l: LanguageCode) => void;
  setActiveScreen: (s: AppScreen) => void;
  toggleFullScreenCashier: () => void;
}

export const useAppStore = create<AppStoreState>((set) => ({
  isInitialized: false,
  isLocked: false,
  theme: "light",
  language: "en",
  activeScreen: "pos",
  fullScreenCashier: false,
  business: null,
  enabledFeatures: [],
  session: null,

  setInitialized: (isInitialized) => set({ isInitialized }),
  setBusiness: (business, features) =>
    set({
      business,
      language: business.language,
      enabledFeatures: features ?? getProfileMeta(business.business_type).defaultFeatures,
    }),
  switchProfile: (code) =>
    set((state) => ({
      business: state.business ? { ...state.business, business_type: code } : null,
      enabledFeatures: getProfileMeta(code).defaultFeatures,
    })),
  toggleFeature: (key) =>
    set((state) => ({
      enabledFeatures: state.enabledFeatures.includes(key)
        ? state.enabledFeatures.filter((k) => k !== key)
        : [...state.enabledFeatures, key],
    })),
  setSession: (session) => set({ session, isLocked: false }),
  setLocked: (isLocked) => set({ isLocked }),
  setTheme: (theme) => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
    set({ theme });
  },
  setLanguage: (language) => set({ language }),
  setActiveScreen: (activeScreen) => set({ activeScreen }),
  toggleFullScreenCashier: () => set((s) => ({ fullScreenCashier: !s.fullScreenCashier })),
}));
