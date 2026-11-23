import React from "react";
import { Alert, Platform, Pressable, Text } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockBack = jest.fn(); const mockReplace = jest.fn(); let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  router: { back: (...a: unknown[]) => mockBack(...a), push: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), canGoBack: () => mockCanGoBack },
}));
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ getToken: jest.fn() }) }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(), impactAsync: jest.fn(), NotificationFeedbackType: {}, ImpactFeedbackStyle: {} }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null), setItem: jest.fn() }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({ background: "#111", foreground: "#eee", card: "#222", primary: "#c9a439", primaryForeground: "#111", muted: "#333", mutedForeground: "#888", border: "#444", accent: "#c9a439", secondary: "#777", destructive: "#c33" }) }));
jest.mock("@workspace/api-client-react", () => require("./__mocks__/api-client-react"));
// Picker stub: "Pick" sets 2024-05-06 09:30 local; "Dismiss" cancels.
jest.mock("@react-native-community/datetimepicker", () => {
  const { Pressable, Text, View } = require("react-native");
  return function Picker(props: any) {
    return (
      <View>
        <Pressable testID="stub-pick" onPress={() => props.onChange({ type: "set" }, new Date(2024, 4, 6, 9, 30))}><Text>Pick</Text></Pressable>
        <Pressable testID="stub-dismiss" onPress={() => props.onChange({ type: "dismissed" }, undefined)}><Text>Dismiss</Text></Pressable>
      </View>
    );
  };
});

import { DateTimeField } from "@/components/DateTimeField";
import { ScreenBackButton } from "@/components/ScreenBackButton";
import { communityTimeToIso, communityTimeToLocal } from "@/app/(tabs)/life/community";

let r: any;
const api = jest.requireMock("@workspace/api-client-react");
const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>;
const setOS = (os: string) => Object.defineProperty(Platform, "OS", { get: () => os, configurable: true });
let alertSpy: jest.SpyInstance;
beforeEach(() => { setOS("ios"); alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {}); mockBack.mockReset(); mockReplace.mockReset(); });
afterEach(() => alertSpy.mockRestore());

describe("DateTimeField (iOS)", () => {
  it("Cancel never calls onChange; Done commits a local key", async () => {
    const onChange = jest.fn();
    r = await render(<DateTimeField value="2024-01-01" onChange={onChange} testID="f" />);
    await fireEvent.press(r.getByTestId("f"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("f-cancel"));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(r.getByTestId("f"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("f-done"));
    expect(onChange).toHaveBeenCalledWith("2024-05-06");
  });
  it("datetime mode yields YYYY-MM-DDTHH:MM and Clear sends null", async () => {
    const onChange = jest.fn();
    r = await render(<DateTimeField mode="datetime" value="2024-01-01T08:00" onChange={onChange} clearable testID="f" />);
    await fireEvent.press(r.getByTestId("f"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("f-done"));
    expect(onChange).toHaveBeenLastCalledWith("2024-05-06T09:30");
    await fireEvent.press(r.getByTestId("f-clear"));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe("DateTimeField (Android)", () => {
  it("dismiss does nothing; set commits", async () => {
    setOS("android");
    const onChange = jest.fn();
    r = await render(<DateTimeField value={null} onChange={onChange} testID="f" />);
    await fireEvent.press(r.getByTestId("f"));
    await fireEvent.press(r.getByTestId("stub-dismiss"));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(r.getByTestId("f"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    expect(onChange).toHaveBeenCalledWith("2024-05-06");
  });
});

describe("DateTimeField (web)", () => {
  it("renders a native HTML input with the right type", async () => {
    setOS("web");
    const onChange = jest.fn();
    r = await render(<DateTimeField mode="datetime" value="2024-01-01T08:00" onChange={onChange} clearable testID="f" />);
    const find = (n: any): any => !n || typeof n !== "object" ? null : n.type === "input" ? n : [].concat(n.children ?? []).map(find).find(Boolean) ?? null;
    const input = find(r.toJSON());
    expect(input.props.type).toBe("datetime-local");
    await act(async () => input.props.onChange({ target: { value: "2024-02-03T10:15" } }));
    expect(onChange).toHaveBeenLastCalledWith("2024-02-03T10:15");
    await act(async () => input.props.onChange({ target: { value: "" } }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe("ScreenBackButton", () => {
  it("goes back when possible, otherwise replaces to fallback", async () => {
    mockCanGoBack = true;
    r = await render(<ScreenBackButton />);
    await fireEvent.press(r.getByTestId("button-back"));
    expect(mockBack).toHaveBeenCalled();
    mockCanGoBack = false;
    r = await render(<ScreenBackButton fallback="/(tabs)" testID="b2" />);
    await fireEvent.press(r.getByTestId("b2"));
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)");
  });
});

describe("Community times", () => {
  it("converts local date+time to ISO and back; legacy HH:MM still reads", async () => {
    const iso = communityTimeToIso("2024-05-06", "09:30")!;
    expect(new Date(iso).getHours()).toBe(9);
    expect(communityTimeToLocal(iso)).toBe("09:30");
    expect(communityTimeToLocal("18:05")).toBe("18:05");
    expect(communityTimeToIso("2024-05-06", null)).toBeUndefined();
  });

  it("create sends ISO startTime through the real screen", async () => {
    const mutateAsync = jest.fn(() => Promise.resolve({}));
    api.useCreateCommunityEvent.mockReturnValue({ mutate: jest.fn(), mutateAsync, isPending: false });
    const Screen = require("@/app/(tabs)/life/community").default;
    r = await render(wrap(<Screen />));
    await fireEvent.press(r.getByTestId("button-add-community"));
    await fireEvent.changeText(r.getByTestId("input-community-title"), "Cookout");
    await fireEvent.press(r.getByTestId("input-community-date"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("input-community-date-done"));
    await fireEvent.press(r.getByTestId("input-community-time"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("input-community-time-done"));
    await fireEvent.press(r.getByTestId("button-save-community"));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    const data = (mutateAsync.mock.calls[0] as any)[0].data;
    expect(data.startDate).toBe("2024-05-06");
    expect(data.startTime).toBe(new Date(2024, 4, 6, 9, 30).toISOString());
  });
});

describe("Growth goals", () => {
  it("delete asks for confirmation, then calls deleteGoal({id})", async () => {
    const goal = { id: 7, title: "Run 10k", category: "health", progress: 20, isCompleted: false, targetDate: "2026-03-01" };
    const del = jest.fn(() => Promise.resolve({}));
    const spy = jest.spyOn(api, "useGetGoals").mockReturnValue({ data: [goal], isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false });
    api.useDeleteGoal.mockReturnValue({ mutateAsync: del, isPending: false });
    const Screen = require("@/app/(tabs)/life/growth").default;
    r = await render(wrap(<Screen />));
    await fireEvent.press(r.getByTestId("button-delete-goal-7"));
    expect(del).not.toHaveBeenCalled();
    const buttons = alertSpy.mock.calls[0][2];
    await act(async () => { await buttons.find((b: any) => b.style === "destructive").onPress(); });
    expect(del).toHaveBeenCalledWith({ id: 7 });
    spy.mockRestore();
  });

  it("edit prefills and sends {id, data} with picked target date", async () => {
    const goal = { id: 8, title: "Read", category: "personal", progress: 0, isCompleted: false, targetDate: null };
    const upd = jest.fn(() => Promise.resolve({}));
    const spy = jest.spyOn(api, "useGetGoals").mockReturnValue({ data: [goal], isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false });
    api.useUpdateGoal.mockReturnValue({ mutateAsync: upd, isPending: false });
    const Screen = require("@/app/(tabs)/life/growth").default;
    r = await render(wrap(<Screen />));
    await fireEvent.press(r.getByTestId("button-edit-goal-8"));
    expect(r.getByTestId("input-goal-title").props.value).toBe("Read");
    await fireEvent.press(r.getByTestId("input-goal-target"));
    await fireEvent.press(r.getByTestId("stub-pick"));
    await fireEvent.press(r.getByTestId("input-goal-target-done"));
    await fireEvent.press(r.getByTestId("button-save-goal"));
    await waitFor(() => expect(upd).toHaveBeenCalledWith({ id: 8, data: { title: "Read", category: "personal", targetDate: "2024-05-06" } }));
    spy.mockRestore();
  });

  it("failed save shows a friendly alert", async () => {
    const goal = { id: 9, title: "X", category: "personal", progress: 0, isCompleted: false };
    const spy = jest.spyOn(api, "useGetGoals").mockReturnValue({ data: [goal], isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false });
    api.useUpdateGoal.mockReturnValue({ mutateAsync: jest.fn(() => Promise.reject(new Error("500"))), isPending: false });
    const Screen = require("@/app/(tabs)/life/growth").default;
    r = await render(wrap(<Screen />));
    await fireEvent.press(r.getByTestId("button-edit-goal-9"));
    await fireEvent.press(r.getByTestId("button-save-goal"));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Couldn't save goal", "Please try again."));
    spy.mockRestore();
  });
});
void Pressable; void Text;
