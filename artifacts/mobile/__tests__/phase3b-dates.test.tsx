import { buildApproxDate, splitApproxDate } from "@/app/(tabs)/life/timeline";
import { buildPersonPayload } from "@/app/(tabs)/life/people";
import { buildGoalPayload } from "@/app/(tabs)/life/growth";
import { clampPickerDate, dateToValue, valueToDate } from "@/components/DateTimeField";

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-router", () => ({ router: { back: jest.fn(), push: jest.fn() }, useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }) }));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("expo-audio", () => ({ AudioModule: {}, RecordingPresets: { HIGH_QUALITY: {} }, setAudioModeAsync: jest.fn(), useAudioRecorder: jest.fn(() => ({})), useAudioRecorderState: jest.fn(() => ({})), useAudioPlayer: jest.fn(() => ({})), useAudioPlayerStatus: jest.fn(() => ({})) }));
jest.mock("expo-file-system/legacy", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ getToken: jest.fn() }) }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({}) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn() }));

describe("phase3b date helpers", () => {
  it("approximate timeline dates", () => {
    expect(buildApproxDate("1987", null)).toBe("1987");
    expect(buildApproxDate("1987", 3)).toBe("1987-03");
    expect(buildApproxDate("87", 3)).toBeNull();
    expect(splitApproxDate("1987-03")).toEqual({ year: "1987", month: 3 });
  });
  it("DateTimeField round-trips local keys without UTC shift", () => {
    const d = valueToDate("date", "2024-03-10")!;
    expect(d.getDate()).toBe(10);
    expect(dateToValue("date", d)).toBe("2024-03-10");
    expect(dateToValue("datetime", valueToDate("datetime", "2024-03-10T23:30")!)).toBe("2024-03-10T23:30");
  });
  it("clamps the initial iOS picker date to tomorrow and the maximum", () => {
    const min = new Date(2026, 10, 24);
    const max = new Date(2026, 10, 30);
    expect(dateToValue("date", clampPickerDate(new Date(2026, 10, 23), min, max))).toBe("2026-11-24");
    expect(dateToValue("date", clampPickerDate(new Date(2026, 11, 1), min, max))).toBe("2026-11-30");
  });
  it("person payload clears removed dates only on edit", () => {
    const draft = { name: " Ana ", relationship: "friend" as const, bio: "", note: "n", birthday: null, anniversary: null, anniversaryLabel: "", inMemory: false, lostDate: null };
    expect(buildPersonPayload(null, draft)).toEqual({ name: "Ana", relationship: "friend", note: "n" });
    expect(buildPersonPayload({ birthday: "1990-01-02" } as any, draft).birthday).toBeNull();
  });
  it("goal payload targetDate", () => {
    expect(buildGoalPayload(null, { title: "x", category: "health", targetDate: "2026-01-01" }).targetDate).toBe("2026-01-01");
    expect(buildGoalPayload({ targetDate: "2026-01-01" } as any, { title: "x", category: "health", targetDate: null }).targetDate).toBeNull();
  });
});
