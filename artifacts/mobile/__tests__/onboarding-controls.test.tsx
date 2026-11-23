import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
const mockReplace = jest.fn(), mockScroll = jest.fn(), mockLayout = jest.fn();
jest.mock("@react-native-async-storage/async-storage", () => ({ setItem: jest.fn(async () => {}) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({ background: "#191919", primary: "#ccaa44", foreground: "#fff", muted: "#333", mutedForeground: "#aaa", primaryForeground: "#000" }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: ({ children }: any) => children }));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: any) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("react-native/Libraries/Lists/FlatList", () => {
  const React = require("react");
  const { View } = require("react-native");
  return { __esModule: true, default: React.forwardRef(({ data, renderItem, onViewableItemsChanged, getItemLayout }: any, ref: any) => {
    mockLayout(getItemLayout(null, 2));
    React.useImperativeHandle(ref, () => ({ scrollToIndex: ({ index }: { index: number }) => {
      mockScroll(index); onViewableItemsChanged({ viewableItems: [{ index }] });
    } }));
    return <View>{renderItem({ item: data[0], index: 0 })}</View>;
  }) };
});
import OnboardingScreen from "../app/onboarding";
beforeEach(() => { mockReplace.mockClear(); mockScroll.mockClear(); (AsyncStorage.setItem as jest.Mock).mockClear(); });
it("Next advances the pager and Get Started opens signup after the last slide", async () => {
  const screen = await render(<OnboardingScreen />);
  for (let i = 0; i < 3; i++) await fireEvent.press(screen.getByRole("button", { name: "Next" }));
  expect(mockScroll.mock.calls.map(([index]) => index)).toEqual([1, 2, 3]);
  const layout = mockLayout.mock.calls[0][0];
  expect(layout.length).toBeGreaterThan(0);
  expect(layout.offset).toBe(2 * layout.length);
  await fireEvent.press(screen.getByRole("button", { name: "Get Started" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-up"));
  expect(AsyncStorage.setItem).toHaveBeenCalledWith("hasSeenOnboarding", "true");
});
it("Skip introduction goes straight to signup instead of depending on offscreen list scrolling", async () => {
  const screen = await render(<OnboardingScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Skip introduction" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-up"));
  expect(mockScroll).not.toHaveBeenCalled();
});
