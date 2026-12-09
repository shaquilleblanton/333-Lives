import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react-native";

import InstructionsScreen from "../app/instructions";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#191919",
    foreground: "#F7F4EF",
    card: "#1F1F23",
    primary: "#C9A439",
    secondary: "#8A8A8F",
    accent: "#93C5FD",
    muted: "#2A2A2E",
    mutedForeground: "#8A8A8F",
    border: "#333338",
  }),
}));

const mockRouter = require("expo-router").router;

describe("Instructions screen", () => {
  beforeEach(() => {
    mockRouter.back.mockClear();
    mockRouter.push.mockClear();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("covers the v1 features and leaves out switched-off ones", async () => {
    const { getByText, queryByText, getByTestId } = await render(<InstructionsScreen />);

    for (const shown of [
      "Today · The 333 Method", "Streak", "Habits", "Schedule", "Legacy Letters",
      "Future Messages", "Secure Vault", "Review", "Profile, Help & Privacy",
    ]) {
      expect(getByText(shown)).toBeTruthy();
    }
    for (const hidden of [
      "Gratitude", "Goals", "Journal", "Life Coach, Affirmations & AI Chat", "Memos", "Memories",
      "Life Timeline", "Tell Your Story", "Tasks", "My Circle", "Workouts", "What's Good",
      "Community", "Family Tree",
    ]) {
      expect(queryByText(hidden)).toBeNull();
    }

    fireEvent.press(getByTestId("instructions-back"));
    expect(mockRouter.back).toHaveBeenCalled();

    fireEvent.press(getByTestId("instructions-help"));
    expect(mockRouter.push).toHaveBeenCalledWith("/help");
  });
});