import React from "react";
import { Text } from "react-native";
import { act, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockCheckIn = jest.fn();
const mockUndo = jest.fn();
const mockPatch = jest.fn();
jest.mock("@workspace/api-client-react", () => ({
  getGetHabitsQueryKey: () => ["/api/habits"],
  getGetDashboardQueryKey: () => ["/api/dashboard"],
  useCheckInHabit: () => ({ mutate: mockCheckIn }),
  useUndoHabitCheckin: () => ({ mutate: mockUndo }),
  useUpdateHabitCheckin: () => ({ mutate: mockPatch }),
}));
const mockImpact = jest.fn();
jest.mock("expo-haptics", () => ({ impactAsync: (...a: unknown[]) => mockImpact(...a), ImpactFeedbackStyle: { Light: "l", Medium: "m" } }));

import { useHabitActions } from "@/hooks/useHabitActions";

let api: ReturnType<typeof useHabitActions>;
function Probe() {
  api = useHabitActions();
  return <Text>x</Text>;
}

it("guards duplicate check-ins per habit and fires one haptic per accepted action", async () => {
  await render(<QueryClientProvider client={new QueryClient()}><Probe /></QueryClientProvider>);
  let first = false, second = false;
  act(() => { first = api.checkInHabit(1, "okay"); second = api.checkInHabit(1, "great"); });
  expect(first).toBe(true);
  expect(second).toBe(false);
  expect(mockCheckIn).toHaveBeenCalledTimes(1);
  expect(mockCheckIn.mock.calls[0][0]).toEqual({ id: 1, data: { status: "okay" } });
  expect(mockImpact).toHaveBeenCalledTimes(1);
  // settle, then undo is accepted
  act(() => mockCheckIn.mock.calls[0][1].onSettled());
  act(() => { api.undoHabit(1); });
  expect(mockUndo.mock.calls[0][0]).toEqual({ id: 1 });
  expect(mockImpact).toHaveBeenCalledTimes(2);
});

it("mood choice PATCHes when already checked and POSTs when not; never undo+redo", async () => {
  mockCheckIn.mockClear(); mockUndo.mockClear(); mockPatch.mockClear();
  await render(<QueryClientProvider client={new QueryClient()}><Probe /></QueryClientProvider>);
  act(() => { api.setHabitMood(2, "struggling", true); });
  expect(mockPatch.mock.calls[0][0]).toEqual({ id: 2, data: { status: "struggling" } });
  expect(mockCheckIn).not.toHaveBeenCalled();
  expect(mockUndo).not.toHaveBeenCalled();
  let dup = true;
  act(() => { dup = api.setHabitMood(2, "okay", true); });
  expect(dup).toBe(false);
  act(() => mockPatch.mock.calls[0][1].onSettled());
  act(() => { api.setHabitMood(3, "okay", false); });
  expect(mockCheckIn.mock.calls[0][0]).toEqual({ id: 3, data: { status: "okay" } });
  expect(mockPatch).toHaveBeenCalledTimes(1);
});
