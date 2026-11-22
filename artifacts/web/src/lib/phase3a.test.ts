import { describe, expect, it } from "vitest";
import { inviteUrl, parseInviteInput } from "./invite";
import { literalDate, mediaSrc } from "./media";

const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("phase 3a client helpers", () => {
  it("prefers access urls and falls back to legacy storage paths", () => {
    expect(mediaSrc("/api/media/stream?token=x", "/objects/a")).toBe("/api/media/stream?token=x");
    expect(mediaSrc(null, "/objects/a")).toBe("/api/storage/objects/a");
    expect(mediaSrc(null, null)).toBeUndefined();
  });
  it("keeps unlock dates as literal calendar days", () => {
    expect(literalDate("2031-12-31")).toBe("2031-12-31");
    expect(literalDate("2031-02-30")).toBeNull();
  });
  it("parses invite codes and links", () => {
    expect(parseInviteInput(TOKEN)).toBe(TOKEN);
    expect(parseInviteInput(`https://x.app/invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteInput(`lives333://invite/${TOKEN}`)).toBe(TOKEN);
    expect(parseInviteInput("nope")).toBeNull();
    expect(inviteUrl("https://x.app", "", TOKEN)).toBe(`https://x.app/invite/${TOKEN}`);
  });
});
