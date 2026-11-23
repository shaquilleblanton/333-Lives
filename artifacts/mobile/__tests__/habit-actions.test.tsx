import React from "react";
import { Text } from "react-native";
import { act, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockCheckIn = jest.fn((_args: unknown) => new Promise<void>(resolve => { settleCheckIn = resolve; }));
const mockUndo = jest.fn((_args: unknown) => new Promise<void>(resolve => { settleUndo = resolve; }));
const mockPatch = jest.fn((_args: unknown) => new Promise<void>(resolve => { settlePatch = resolve; }));
let settleCheckIn: () => void = () => {};
let settleUndo: () => void = () => {};
let settlePatch: () => void = () => {};
jest.mock("@workspace/api-client-react", () => ({
  getGetHabitsQueryKey: () => ["/api/habits"],
  getGetDashboardQueryKey: () => ["/api/dashboard"],
  useCheckInHabit: () => ({ mutateAsync: mockCheckIn }),
  useUndoHabitCheckin: () => ({ mutateAsync: mockUndo }),
  useUpdateHabitCheckin: () => ({ mutateAsync: mockPatch }),
}));
const mockImpact = jest.fn(async (..._args: unknown[]) => {});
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
  await act(async () => settleCheckIn());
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
  await act(async () => settlePatch());
  act(() => { api.setHabitMood(3, "okay", false); });
  expect(mockCheckIn.mock.calls[0][0]).toEqual({ id: 3, data: { status: "okay" } });
  expect(mockPatch).toHaveBeenCalledTimes(1);
  await act(async () => settleCheckIn());
});

it("settles independent habits even when the second mutation finishes first", async () => {
  mockCheckIn.mockReset();
  let finishA!: () => void, finishB!: () => void;
  mockCheckIn.mockImplementationOnce(() => new Promise<void>(resolve => { finishA = resolve; }))
    .mockImplementationOnce(() => new Promise<void>(resolve => { finishB = resolve; }));
  await render(<QueryClientProvider client={new QueryClient()}><Probe /></QueryClientProvider>);
  await act(async () => { api.checkInHabit(51); api.checkInHabit(52); });
  await waitFor(() => expect(api.isBusy(51)).toBe(true));
  await waitFor(() => expect(api.isBusy(52)).toBe(true));
  await act(async () => finishB());
  expect(api.isBusy(51)).toBe(true);
  expect(api.isBusy(52)).toBe(false);
  await act(async () => finishA());
  expect(api.isBusy(51)).toBe(false);
});
