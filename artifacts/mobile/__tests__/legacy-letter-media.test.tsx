import React from "react";
import { Alert } from "react-native";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockAudioState = { isRecording: false, durationMillis: 2300 };

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ getToken: jest.fn() }) }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-audio", () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })) },
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioRecorder: jest.fn(() => ({
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(() => { mockAudioState.isRecording = true; }),
    stop: jest.fn(async () => { mockAudioState.isRecording = false; }),
    get uri() { return "file:///legacy-recording.m4a"; },
    get isRecording() { return mockAudioState.isRecording; },
  })),
  useAudioRecorderState: jest.fn(() => mockAudioState),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), replace: jest.fn() })),
  useAudioPlayerStatus: jest.fn(() => ({ playing: false, didJustFinish: false })),
}));
jest.mock("expo-file-system/legacy", () => ({
  downloadAsync: jest.fn(async (_u: string, to: string) => ({ status: 200, uri: to, mimeType: "video/mp4" })),
  cacheDirectory: "file:///cache/",
  getInfoAsync: jest.fn(async () => ({ exists: true, size: 2048 })),
  deleteAsync: jest.fn(async () => {}),
  createUploadTask: jest.fn(() => ({
    uploadAsync: jest.fn(async () => ({ status: 200 })),
  })),
}));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn() }));
jest.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#191919", foreground: "#fff", card: "#222", primary: "#c9a439",
    primaryForeground: "#191919", muted: "#333", mutedForeground: "#888",
    border: "#444", accent: "#c9a439",
  }),
}));
const mockFresh = jest.fn();
jest.mock("@/utils/signedMedia", () => ({ signedMedia: { fresh: (...a: unknown[]) => mockFresh(...a) } }));
jest.mock("@workspace/api-client-react", () => require("./__mocks__/api-client-react"));

const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;
const api = jest.requireMock("@workspace/api-client-react");
const audio = jest.requireMock("expo-audio");
const fs = jest.requireMock("expo-file-system/legacy");
const sharing = jest.requireMock("expo-sharing");
const base = { recipientName: "Alex", recipientRelation: null, triggerType: "manual", triggerDate: null, status: "draft", isSealed: false, content: null, mediaUrl: "/objects/raw-letter.m4a", createdAt: "2024-01-01T00:00:00Z", updatedAt: "2024-01-01T00:00:00Z" };
let Screen: React.ComponentType;
let player: any;
beforeAll(() => { Screen = require("../app/(tabs)/life/legacy-letters").default; });
beforeEach(() => {
  api.__reset(); mockFresh.mockReset(); fs.downloadAsync.mockClear(); sharing.shareAsync.mockClear();
  player = { play: jest.fn(), pause: jest.fn(), replace: jest.fn() };
  audio.useAudioPlayer.mockImplementation(() => player);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

async function openLetter(letter: any) {
  api.__setLegacyLetters([letter]);
  const r = await render(wrap(<Screen />));
  await fireEvent.press(r.getByText(letter.title));
  return r;
}

describe("Legacy letter signed media", () => {
  it("voice plays via owner-only signed URL; no raw path, no auth header", async () => {
    mockFresh.mockResolvedValue("https://x/api/media/s-voice");
    const r = await openLetter({ ...base, id: 11, title: "Voice for Alex", mediaType: "voice", mediaAccessUrl: "/api/media/s-voice" });
    await fireEvent.press(r.getByLabelText("Play voice letter"));
    await waitFor(() => expect(player.play).toHaveBeenCalled());
    expect(mockFresh).toHaveBeenCalledWith("/api/media/s-voice", null, { resource: "legacy-letter", id: 11 });
    expect(player.replace).toHaveBeenCalledWith({ uri: "https://x/api/media/s-voice" });
  });

  it("video export downloads the signed URL without headers, then shares", async () => {
    mockFresh.mockResolvedValue("https://x/api/media/s-video");
    const r = await openLetter({ ...base, id: 12, title: "Video for Alex", mediaType: "video", mediaUrl: "/objects/v.mp4", mediaAccessUrl: "/api/media/s-video" });
    await fireEvent.press(r.getByLabelText("Open video letter"));
    await waitFor(() => expect(sharing.shareAsync).toHaveBeenCalled());
    expect(fs.downloadAsync.mock.calls[0][0]).toBe("https://x/api/media/s-video");
    expect(fs.downloadAsync.mock.calls[0][2]).toBeUndefined();
    expect(mockFresh).toHaveBeenCalledWith("/api/media/s-video", null, { resource: "legacy-letter", id: 12 });
  });

  it("refused remint shows an error and never falls back to raw storage", async () => {
    mockFresh.mockResolvedValue(undefined);
    const r = await openLetter({ ...base, id: 13, title: "Expired", mediaType: "voice", mediaAccessUrl: "/api/media/s-old" });
    await fireEvent.press(r.getByLabelText("Play voice letter"));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Couldn't play recording", expect.any(String)));
    expect(player.replace).not.toHaveBeenCalled();
  });

  it("re-mints a missing signed URL by record reference without sending the raw path", async () => {
    mockFresh.mockResolvedValue("https://x/api/media/new-signed-letter");
    const r = await openLetter({ ...base, id: 14, title: "Bare", mediaType: "voice", mediaAccessUrl: null });
    await fireEvent.press(r.getByLabelText("Play voice letter"));
    await waitFor(() => expect(player.replace).toHaveBeenCalledWith({ uri: "https://x/api/media/new-signed-letter" }));
    expect(mockFresh).toHaveBeenCalledWith(null, null, { resource: "legacy-letter", id: 14 });
  });
});
