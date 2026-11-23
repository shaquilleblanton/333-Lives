import React from "react";
import { Alert, Linking } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null), setItem: jest.fn() }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({ background: "#111", foreground: "#eee", card: "#222", primary: "#c9a439", primaryForeground: "#111", muted: "#333", mutedForeground: "#888", border: "#444", destructive: "#c33" }) }));
jest.mock("@workspace/api-client-react", () => require("./__mocks__/api-client-react"));
const mockPlayer = { play: jest.fn(), pause: jest.fn(), replace: jest.fn() };
jest.mock("expo-audio", () => ({
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => ({ playing: false, didJustFinish: false }),
}));
const mockFresh = jest.fn();
jest.mock("@/utils/signedMedia", () => ({ signedMedia: { fresh: (...a: unknown[]) => mockFresh(...a) } }));

const api = jest.requireMock("@workspace/api-client-react");
const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;
const base = { unlockDate: "2024-01-01", createdAt: "2023-01-01T00:00:00Z", recipientName: null, content: null, audioUrl: "/objects/raw-path" };
let alertSpy: jest.SpyInstance;
let Screen: React.ComponentType;
beforeAll(() => { Screen = require("@/app/(tabs)/life/future").default; });
beforeEach(() => {
  api.__reset(); mockFresh.mockReset(); Object.values(mockPlayer).forEach((f) => f.mockReset());
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("unlocked old audio plays in-app via the signed URL only", async () => {
  api.__setMessages([{ ...base, id: 1, title: "Voice", type: "audio", isUnlocked: true, dateReached: true, hasPasscode: false, requiresPasscode: false, audioAccessUrl: "/api/media/signed-1" }]);
  mockFresh.mockResolvedValue("https://x/api/media/signed-1");
  const r = await render(wrap(<Screen />));
  await fireEvent.press(r.getByTestId("button-play-message-1"));
  await waitFor(() => expect(mockPlayer.play).toHaveBeenCalled());
  expect(mockFresh).toHaveBeenCalledWith("/api/media/signed-1", undefined, { resource: "message", id: 1 });
  expect(mockPlayer.replace).toHaveBeenCalledWith({ uri: "https://x/api/media/signed-1" });
  expect(JSON.stringify(mockFresh.mock.calls)).not.toContain("raw-path");
});

test("old video opens externally through a fresh signed URL", async () => {
  api.__setMessages([{ ...base, id: 2, title: "Clip", type: "video", isUnlocked: true, dateReached: true, hasPasscode: false, requiresPasscode: false, audioAccessUrl: "/api/media/signed-2" }]);
  mockFresh.mockResolvedValue("https://x/signed-2");
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  const r = await render(wrap(<Screen />));
  await fireEvent.press(r.getByTestId("button-open-video-2"));
  await waitFor(() => expect(open).toHaveBeenCalledWith("https://x/signed-2"));
});

test("sealed message shows no media controls and never mints", async () => {
  api.__setMessages([{ ...base, id: 3, title: "Later", type: "audio", isUnlocked: false, dateReached: false, hasPasscode: false, requiresPasscode: false, audioAccessUrl: null }]);
  const r = await render(wrap(<Screen />));
  expect(r.queryByTestId("button-play-message-3")).toBeNull();
  expect(r.getByText("SEALED")).toBeTruthy();
  expect(mockFresh).not.toHaveBeenCalled();
});

test("unlocked media without a signed URL does not fall back to raw storage", async () => {
  api.__setMessages([{ ...base, id: 4, title: "Odd", type: "audio", isUnlocked: true, dateReached: true, hasPasscode: false, requiresPasscode: false, audioAccessUrl: null }]);
  const r = await render(wrap(<Screen />));
  expect(r.getByTestId("message-media-missing-4")).toBeTruthy();
  expect(r.queryByTestId("button-play-message-4")).toBeNull();
});

test("passcode message: URL from unlock is used; refused remint asks to unlock again", async () => {
  api.__setMessages([{ ...base, id: 5, title: "Secret", type: "audio", isUnlocked: false, dateReached: true, hasPasscode: true, requiresPasscode: true, audioAccessUrl: null }]);
  const mutateAsync = jest.fn(async () => ({ id: 5, title: "Secret", type: "audio", content: null, unlockDate: "2024-01-01", audioAccessUrl: "/api/media/after-unlock" }));
  api.useUnlockMessage.mockReturnValue({ mutateAsync, isPending: false });
  mockFresh.mockResolvedValue(undefined); // remint 403 -> no URL
  const r = await render(wrap(<Screen />));
  await fireEvent.changeText(r.getByPlaceholderText("Enter passcode"), "1234");
  await fireEvent.press(r.getByText("Reveal"));
  await waitFor(() => r.getByTestId("button-play-message-5"));
  expect(mutateAsync).toHaveBeenCalledWith({ id: 5, data: { passcode: "1234" } });
  await fireEvent.press(r.getByTestId("button-play-message-5"));
  await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Unlock again", expect.any(String)));
  expect(mockFresh).toHaveBeenCalledWith("/api/media/after-unlock", undefined, { resource: "message", id: 5 });
  expect(mockPlayer.play).not.toHaveBeenCalled();
  await waitFor(() => r.getByPlaceholderText("Enter passcode"));
});
