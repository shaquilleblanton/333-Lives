/**
 * UI tests for the 333 intentions flow – Setup & Active states.
 *
 * Covers:
 *  - Setup state: renders form, disables button, calls createIntention × 3
 *  - Error handling: shows Alert on network failure rather than broken UI
 *  - Active state: renders intentions, toggles completion, shows ALL COMPLETE
 */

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

jest.mock("@workspace/api-client-react", () =>
  require("./__mocks__/api-client-react"),
);

// ── Helpers ────────────────────────────────────────────────────────────────

function withProviders(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

let TodayScreen: React.ComponentType;
let mockApi: any;

beforeAll(() => {
  mockApi = require("./__mocks__/api-client-react");
  TodayScreen = require("../app/(tabs)/index").default;
});

beforeEach(() => {
  mockApi.__reset();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(async () => {
  await cleanup();
});

describe("Phase 3B: per-line persistence", () => {
  it("persists a single line on Done and ignores the duplicate blur", async () => {
    mockApi.__setIntentions([]);
    await render(withProviders(<TodayScreen />));
    const { getByPlaceholderText } = require("@testing-library/react-native").screen;
    await fireEvent.changeText(getByPlaceholderText("Call Mom and really listen"), "Only one");
    await act(async () => {
      fireEvent(getByPlaceholderText("Call Mom and really listen"), "submitEditing");
      fireEvent(getByPlaceholderText("Call Mom and really listen"), "blur");
    });
    const mutateAsync = mockApi.useCreateIntention().mutateAsync;
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({
      data: expect.objectContaining({ text: "Only one", order: 0 }),
    });
  });

  it("shows a friendly message on 409 instead of a generic error", async () => {
    const { Alert } = require("react-native");
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockApi.__setIntentions([]);
    mockApi.__setCreateError(Object.assign(new Error("Conflict"), { status: 409 }));
    await render(withProviders(<TodayScreen />));
    const { getByPlaceholderText } = require("@testing-library/react-native").screen;
    await fireEvent.changeText(getByPlaceholderText("Finish the proposal draft"), "Dup");
    await act(async () => { fireEvent(getByPlaceholderText("Finish the proposal draft"), "blur"); });
    expect(alertSpy).toHaveBeenCalledWith("Already saved", expect.stringContaining("refreshed"));
    alertSpy.mockRestore();
  });
});
