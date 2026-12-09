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
jest.mock("@/components/ScreenBackButton", () => {
  const { Text } = require("react-native");
  return { ScreenBackButton: ({ fallback }: any) => <Text testID="button-back">{`back:${fallback}`}</Text> };
});

const mockApi = require("./__mocks__/api-client-react");
const Screen = require("../app/(tabs)/blocked-people").default;
const { blockedDisplayName } = require("../app/(tabs)/blocked-people");

const wrap = () => <QueryClientProvider client={new QueryClient()}><Screen /></QueryClientProvider>;

beforeEach(() => { mockApi.__reset(); });
afterEach(async () => { await cleanup(); });

it("shows header, back to Profile and empty state", async () => {
  const r = await render(wrap());
  expect(r.getByText("Blocked People")).toBeTruthy();
  expect(r.getByText("back:/(tabs)/profile")).toBeTruthy();
  expect(r.getByTestId("blocked-empty")).toBeTruthy();
});

it("lists server blocks with Person #id fallback and unblocks after confirm", async () => {
  mockApi.__setPulseBlocks([{ userId: 77, createdAt: "2026-01-05T12:00:00Z" }]);
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const r = await render(wrap());
  expect(r.getByText("Person #77")).toBeTruthy();
  fireEvent.press(r.getByTestId("button-unblock-77"));
  const buttons = alertSpy.mock.calls[0][2] as any[];
  await act(async () => { await buttons.find((b) => b.text === "Unblock").onPress(); });
  expect(mockApi.__unblockUser).toHaveBeenCalledWith({ userId: 77 });
  expect(r.queryByText("Person #77")).toBeNull();
});

it("maps names only from the user's own linked People entries", () => {
  expect(blockedDisplayName(5, [{ linkedUserId: 5, name: "Ana" }])).toBe("Ana");
  expect(blockedDisplayName(6, [{ linkedUserId: 5, name: "Ana" }])).toBe("Person #6");
});
