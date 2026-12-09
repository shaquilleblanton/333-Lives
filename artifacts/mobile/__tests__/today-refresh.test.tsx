import React from "react";
import { Alert } from "react-native";
import { render, fireEvent, act, cleanup } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ── Mocks ─────────────────────────────────────────────────────────────────

jest.mock("@clerk/expo", () => ({
  useUser: () => ({ user: null }),
  useClerk: () => ({ signOut: jest.fn() }),
  useAuth: () => ({ userId: "user_test", isLoaded: true, isSignedIn: true }),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  const R = require("react");
  return {
    __esModule: true,
    default: (p: any) => R.createElement(View, p),
    Circle: (p: any) => R.createElement(View, p),
  };
});

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

const mockPalette = {
  background: "#191919",
  foreground: "#F7F4EF",
  card: "#1F1F23",
  cardForeground: "#F7F4EF",
  primary: "#C9A439",
  primaryForeground: "#191919",
  muted: "#2A2A2E",
  mutedForeground: "#8A8A8F",
  border: "#333338",
  input: "#2A2A2E",
  text: "#F7F4EF",
  tint: "#C9A439",
  radius: 12,
};

jest.mock("@/contexts/ThemeContext", () => ({
  useTheme: () => ({ palette: mockPalette }),
}));

jest.mock("@/hooks/useColors", () => ({
  useColors: () => mockPalette,
}));

jest.mock("@/components/FeedbackNudgeBanner", () => ({
  FeedbackNudgeBanner: () => null,
}));

jest.mock("@/components/CompletionRing", () => ({
  CompletionRing: () => null,
}));

jest.mock("@/components/KeyboardAwareScrollViewCompat", () => {
  const { ScrollView } = require("react-native");
  return { KeyboardAwareScrollViewCompat: ScrollView };
});

jest.mock("@workspace/api-client-react", () => require("./__mocks__/api-client-react"));

let mockNow = new Date(2026, 2, 10, 23, 59);
jest.mock("@/hooks/useLocalNow", () => ({ useLocalNow: () => mockNow }));

let appStateHandler: ((s: string) => void) | null = null;
const { AppState } = require("react-native");
jest.spyOn(AppState, "addEventListener").mockImplementation((_e: any, h: any) => {
  appStateHandler = h;
  return { remove: jest.fn() } as any;
});

const mockApi = require("./__mocks__/api-client-react");
const TodayScreen = require("../app/(tabs)/index").default;

function setup() {
  const qc = new QueryClient();
  const spy = jest.spyOn(qc, "invalidateQueries");
  const ui = (
    <QueryClientProvider client={qc}><TodayScreen /></QueryClientProvider>
  );
  return { qc, spy, ui };
}
const keys = (spy: jest.SpyInstance) => spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));

beforeEach(() => {
  mockApi.__reset();
  mockNow = new Date(2026, 2, 10, 23, 59);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(async () => { await cleanup(); });

it("refetches intentions, habits, dashboard and people reminders when the app returns to foreground", async () => {
  mockApi.__setIntentions([]);
  const { spy, ui } = setup();
  await render(ui);
  spy.mockClear();
  await act(async () => { appStateHandler?.("active"); });
  const k = keys(spy);
  expect(k).toEqual(expect.arrayContaining([
    JSON.stringify(mockApi.getGetIntentionsQueryKey()),
    JSON.stringify(mockApi.getGetHabitsQueryKey()),
    JSON.stringify(mockApi.getGetDashboardQueryKey()),
    JSON.stringify(mockApi.getGetPeopleRemindersQueryKey()),
  ]));
});

it("on local date rollover clears stale drafts, updates the header date and refetches", async () => {
  mockApi.__setIntentions([]);
  const { qc, spy, ui } = setup();
  const r = await render(ui);
  await fireEvent.changeText(r.getByPlaceholderText("Call Mom and really listen"), "Before midnight");
  expect(r.getByText(/March 10/)).toBeTruthy();
  spy.mockClear();
  mockNow = new Date(2026, 2, 11, 0, 1);
  await r.rerender(<QueryClientProvider client={qc}><TodayScreen /></QueryClientProvider>);
  expect(r.getByText(/March 11/)).toBeTruthy();
  expect(r.getByPlaceholderText("Call Mom and really listen").props.value).toBe("");
  expect(mockApi.useCreateIntention().mutateAsync).not.toHaveBeenCalled();
  expect(keys(spy)).toEqual(expect.arrayContaining([
    JSON.stringify(mockApi.getGetIntentionsQueryKey()),
    JSON.stringify(mockApi.getGetPeopleRemindersQueryKey()),
  ]));
});
