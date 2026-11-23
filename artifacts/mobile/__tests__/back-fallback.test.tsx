import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockBack = jest.fn(); const mockReplace = jest.fn(); let mockCan = true;
jest.mock("expo-router", () => ({
  router: { back: () => mockBack(), push: jest.fn(), replace: (p: string) => mockReplace(p), canGoBack: () => mockCan },
  useLocalSearchParams: () => ({ date: "2024-05-06" }),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null), setItem: jest.fn() }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({ background: "#111", foreground: "#eee", card: "#222", primary: "#c9a439", primaryForeground: "#111", muted: "#333", mutedForeground: "#888", border: "#444", accent: "#c9a439", secondary: "#777", destructive: "#c33" }) }));
jest.mock("@workspace/api-client-react", () => {
  const base = jest.requireActual("./__mocks__/api-client-react");
  const q = () => ({ data: undefined, isLoading: false, isError: false, refetch: jest.fn() });
  return { ...base, useGetAnnualReview: base.useGetAnnualReview ?? q, useGetAffirmations: base.useGetAffirmations ?? q, getGetAffirmationsQueryKey: base.getGetAffirmationsQueryKey ?? (() => ["affirmations"]), useGetIntentions: base.useGetIntentions ?? q, getGetIntentionsQueryKey: base.getGetIntentionsQueryKey ?? (() => ["intentions"]) };
});

const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;
beforeEach(() => { mockBack.mockReset(); mockReplace.mockReset(); });

describe.each([["review", "@/app/review"], ["day-detail", "@/app/day-detail"]])("%s back", (_n, path) => {
  it("is an accessible button with visible Back text and goes back with history", async () => {
    mockCan = true;
    const Screen = require(path).default;
    const r = await render(wrap(<Screen />));
    const b = r.getByTestId("button-back");
    expect(b.props.accessibilityRole).toBe("button");
    expect(b.props.accessibilityLabel).toBe("Go back");
    expect(r.getByText("Back")).toBeTruthy();
    await fireEvent.press(b);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });
  it("replaces to /(tabs) without history", async () => {
    mockCan = false;
    const Screen = require(path).default;
    const r = await render(wrap(<Screen />));
    await fireEvent.press(r.getByTestId("button-back"));
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)");
    expect(mockBack).not.toHaveBeenCalled();
  });
});
