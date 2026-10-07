import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { Appearance } from "react-native";

import type {
  AppLanguage,
  AppTheme,
  ThemePreference,
  DutyStatus,
  LOARequest,
  Mission,
  NewsItem,
  NotificationItem,
  User,
} from "@/models";

/**
 * Beim Start laeuft die Sitzungswiederherstellung asynchron. Mit einem blossen
 * Booleschen Wert waere der Zustand waehrenddessen "nicht angemeldet", der
 * Login-Screen blitzte kurz auf und wuerde dann durch die Tabs ersetzt.
 */
export type AuthStatus = "loading" | "authed" | "anon";

/**
 * Einzige Quelle fuer Sichtbarkeit im Client: die vom Server gelieferte
 * Berechtigungsliste des angemeldeten Nutzers. Keine eigene Rollenlogik.
 */
export function has(permission: string): boolean {
  const user = useAppStore.getState().user;
  return (user?.permissions ?? []).includes(permission);
}

interface AppState {
  user: User | null;
  authStatus: AuthStatus;
  setAuthStatus: (status: AuthStatus) => void;
  token: string | null;
  login: (user: User) => void;
  logout: () => void;
  setToken: (token: string | null) => void;

  /** true, wenn ein Schluesselpaar existiert, der KEK aber noch nicht eingegeben wurde. */
  cryptoLocked: boolean;
  setCryptoLocked: (locked: boolean) => void;

  /** Aufgeloestes Erscheinungsbild; alle Bildschirme lesen nur diesen Wert. */
  theme: AppTheme;
  themePreference: ThemePreference;
  language: AppLanguage;
  setTheme: (theme: AppTheme) => void;
  setDefaultTheme: (preference: ThemePreference) => void;
  /** Vom Wurzel-Layout bei geaendertem System-Erscheinungsbild aufgerufen. */
  applySystemScheme: (scheme: "light" | "dark" | null | undefined) => void;
  setLanguage: (lang: AppLanguage) => void;

  dutyStatus: DutyStatus["status"];
  dutyLoading: boolean;
  setDutyStatus: (status: DutyStatus["status"]) => void;
  setDutyLoading: (loading: boolean) => void;

  missions: Mission[];
  missionsLoading: boolean;
  setMissions: (missions: Mission[]) => void;
  setMissionsLoading: (loading: boolean) => void;
  updateMission: (id: string, patch: Partial<Mission>) => void;
  removeMission: (id: string) => void;

  news: NewsItem[];
  newsLoading: boolean;
  setNews: (news: NewsItem[]) => void;
  setNewsLoading: (loading: boolean) => void;
  updateNewsItem: (id: string, patch: Partial<NewsItem>) => void;
  addNewsItem: (item: NewsItem) => void;
  removeNewsItem: (id: string) => void;

  loaRequests: LOARequest[];
  loaLoading: boolean;
  setLOARequests: (reqs: LOARequest[]) => void;
  setLOALoading: (loading: boolean) => void;
  updateLOA: (id: string, patch: Partial<LOARequest>) => void;
  addLOA: (req: LOARequest) => void;

  notifications: NotificationItem[];
  notificationsLoading: boolean;
  setNotifications: (notifs: NotificationItem[]) => void;
  setNotificationsLoading: (loading: boolean) => void;
  markAllNotificationsRead: () => void;

  avatarUriMap: Record<string, string>;
  setAvatarUri: (userId: string, uri: string | null) => void;

  /** Ziel aus einem Benachrichtigungs-Tap, das auf die Entsperrung wartet. */
  pendingNotificationRoute: string | null;
  setPendingNotificationRoute: (route: string | null) => void;

  /**
   * Im Cloud-Betrieb gewaehlte Schule (Schul-Waehler vor der Anmeldung).
   * Im Selbsthosting bleibt sie leer — die Instanz gehoert genau einer Schule.
   */
  selectedSchool: { id: string; name: string } | null;
  setSelectedSchool: (school: { id: string; name: string } | null) => void;
}

function resolveTheme(preference: ThemePreference): AppTheme {
  if (preference !== "system") return preference;
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

/** Gespeicherte Farbthemen aus V1 auf Hell oder Dunkel abbilden. */
function legacyPreference(theme: string | undefined): ThemePreference {
  if (theme === undefined) return "system";
  return theme === "dark" || theme === "crimson" || theme === "midnight" ? "dark" : "light";
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      user: null,
      authStatus: "loading",
      setAuthStatus: (authStatus) => set({ authStatus }),
      token: null,
      login: (user) => set({ user, authStatus: "authed" }),
      logout: () =>
        set((s) => ({
          user: null,
          authStatus: "anon",
          token: null,
          cryptoLocked: false,
          theme: s.theme,
          dutyStatus: "off_duty",
          missions: [],
          news: [],
          loaRequests: [],
          notifications: [],
          pendingNotificationRoute: null,
        })),
      setToken: (token) => set({ token }),

      cryptoLocked: false,
      setCryptoLocked: (cryptoLocked) => set({ cryptoLocked }),

      theme: resolveTheme("system"),
      themePreference: "system",
      language: "de",
      setTheme: (theme) => set({ theme }),
      setDefaultTheme: (themePreference) => set({ themePreference, theme: resolveTheme(themePreference) }),
      applySystemScheme: (scheme) => set((s) => (s.themePreference === "system" ? { theme: scheme === "dark" ? "dark" : "light" } : {})),
      setLanguage: (language) => set({ language }),

      dutyStatus: "off_duty",
      dutyLoading: false,
      setDutyStatus: (dutyStatus) => set({ dutyStatus }),
      setDutyLoading: (dutyLoading) => set({ dutyLoading }),

      missions: [],
      missionsLoading: false,
      setMissions: (missions) => set({ missions }),
      setMissionsLoading: (missionsLoading) => set({ missionsLoading }),
      updateMission: (id, patch) =>
        set((s) => ({
          missions: s.missions.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),
      removeMission: (id) =>
        set((s) => ({ missions: s.missions.filter((m) => m.id !== id) })),

      news: [],
      newsLoading: false,
      setNews: (news) => set({ news }),
      setNewsLoading: (newsLoading) => set({ newsLoading }),
      updateNewsItem: (id, patch) =>
        set((s) => ({
          news: s.news.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        })),
      addNewsItem: (item) => set((s) => ({ news: [item, ...s.news] })),
      removeNewsItem: (id) =>
        set((s) => ({ news: s.news.filter((n) => n.id !== id) })),

      loaRequests: [],
      loaLoading: false,
      setLOARequests: (loaRequests) => set({ loaRequests }),
      setLOALoading: (loaLoading) => set({ loaLoading }),
      updateLOA: (id, patch) =>
        set((s) => ({
          loaRequests: s.loaRequests.map((r) =>
            r.id === id ? { ...r, ...patch } : r
          ),
        })),
      addLOA: (req) => set((s) => ({ loaRequests: [req, ...s.loaRequests] })),

      notifications: [],
      notificationsLoading: false,
      setNotifications: (notifications) => set({ notifications }),
      setNotificationsLoading: (notificationsLoading) =>
        set({ notificationsLoading }),
      markAllNotificationsRead: () =>
        set((s) => ({
          notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
        })),

      avatarUriMap: {},
      setAvatarUri: (userId, uri) =>
        set((s) => ({
          avatarUriMap: uri
            ? { ...s.avatarUriMap, [userId]: uri }
            : Object.fromEntries(
                Object.entries(s.avatarUriMap).filter(([k]) => k !== userId)
              ),
        })),

      pendingNotificationRoute: null,
      setPendingNotificationRoute: (route) => set({ pendingNotificationRoute: route }),

      selectedSchool: null,
      setSelectedSchool: (selectedSchool) => set({ selectedSchool }),
    }),
    {
      name: "paramedic-store-v3",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        themePreference: state.themePreference,
        language: state.language,
        avatarUriMap: state.avatarUriMap,
        selectedSchool: state.selectedSchool,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<AppState> & { theme?: string };
        const themePreference = persisted.themePreference ?? legacyPreference(persisted.theme);
        return {
          ...currentState,
          ...persisted,
          themePreference,
          theme: resolveTheme(themePreference),
          cryptoLocked: false,
        };
      },
    }
  )
);
