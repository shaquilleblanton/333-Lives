import { aiAllowed, aiErrorMessage, aiErrorStatus } from "@/utils/aiErrors";
import { inviteWebUrl, parseInviteInput } from "@/utils/inviteToken";
import { absoluteMediaUrl, literalDate, mediaSrc } from "@/utils/media";

jest.mock("@react-native-async-storage/async-storage", () => ({
  clear: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-secure-store", () => ({ deleteItemAsync: jest.fn(() => Promise.resolve()) }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  readDirectoryAsync: jest.fn(() => Promise.resolve(["vault-1.pdf", "unrelated.json", "rec.m4a"])),
  deleteAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock("@workspace/api-client-react", () => ({ getBaseUrl: () => "https://api.example.app" }));

const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("media urls", () => {
  it("prefers access url and makes it absolute against the api origin", () => {
    expect(mediaSrc("/api/media/stream?token=t", "/objects/a")).toBe("https://api.example.app/api/media/stream?token=t");
  });
  it("falls back to the legacy storage path", () => {
    expect(mediaSrc(null, "/objects/a")).toBe("https://api.example.app/api/storage/objects/a");
  });
  it("never rewrites absolute urls", () => {
    expect(absoluteMediaUrl("https://cdn.example/x.jpg")).toBe("https://cdn.example/x.jpg");
  });
});

describe("literalDate", () => {
  it("keeps the calendar day without UTC conversion", () => {
    expect(literalDate("2030-01-01")).toBe("2030-01-01");
  });
  it("rejects invalid dates", () => {
    expect(literalDate("2030-02-30")).toBeNull();
    expect(literalDate("01/02/2030")).toBeNull();
  });
});

describe("invite parsing", () => {
  it("accepts raw code, web link and deep link", () => {
    expect(parseInviteInput(TOKEN)).toBe(TOKEN);
    expect(parseInviteInput(`https://x.app/invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteInput(`lives333://invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteInput("short")).toBeNull();
  });
  it("derives the web invite url by stripping /api", () => {
    expect(inviteWebUrl("https://x.app/api", TOKEN)).toBe(`https://x.app/invite/${TOKEN}`);
  });
});

describe("ai gate", () => {
  it("requires both consent and enabled", () => {
    expect(aiAllowed(undefined)).toBe(false);
    expect(aiAllowed({ enabled: true, consentAt: null })).toBe(false);
    expect(aiAllowed({ enabled: false, consentAt: "x" })).toBe(false);
    expect(aiAllowed({ enabled: true, consentAt: "x" })).toBe(true);
  });
  it("maps 403 and 429 to friendly copy", () => {
    expect(aiErrorStatus({ status: 429 })).toBe(429);
    expect(aiErrorStatus(new Error("Stream failed (403)"))).toBe(403);
    expect(aiErrorMessage({ status: 429 }, "chat")).toMatch(/limit/);
    expect(aiErrorMessage({ status: 403 }, "coach")).toMatch(/Profile/);
  });
});

