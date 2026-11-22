import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectStorageService } from "../lib/objectStorage";
import { globalErrorHandler } from "../middlewares/errorHandler";
import { HttpError } from "../lib/params";
import * as Sentry from "@sentry/node";
vi.mock("@sentry/node", () => ({ captureException: vi.fn() }));
vi.mock("../lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

afterEach(() => vi.restoreAllMocks());

function file(owner: string | undefined, contentType = "image/jpeg", size = 10) {
  return {
    exists: vi.fn(async () => [true]),
    getMetadata: vi.fn(async () => [{ contentType, size, metadata: owner ? { "custom:aclPolicy": JSON.stringify({ owner, visibility: "private" }) } : {} }]),
    setMetadata: vi.fn(async () => {}),
    delete: vi.fn(async () => {}),
  };
}
describe("object claims and deletion guard", () => {
  it("rejects and deletes a real oversized owned upload, but never a foreign one", async () => {
    const service = new ObjectStorageService();
    const oversized = file("1", "image/jpeg", 26 * 1024 * 1024);
    vi.spyOn(service, "getObjectEntityFile").mockResolvedValue(oversized as never);
    await expect(service.associateObjectEntity("/objects/uploads/1/oversized", 1)).rejects.toThrow("size limit");
    expect(oversized.delete).toHaveBeenCalled();
    const foreign = file("2", "image/jpeg", 26 * 1024 * 1024);
    vi.mocked(service.getObjectEntityFile).mockResolvedValue(foreign as never);
    await expect(service.associateObjectEntity("/objects/uploads/2/oversized", 1)).rejects.toThrow("another user");
    expect(foreign.delete).not.toHaveBeenCalled();
  });
  it("rejects a foreign-owner object even when its pathname is misleading", async () => {
    const service = new ObjectStorageService();
    const object = file("2");
    vi.spyOn(service, "getObjectEntityFile").mockResolvedValue(object as never);
    await expect(service.associateObjectEntity("/objects/uploads/1/fake", 1)).rejects.toThrow("another user");
    expect(object.setMetadata).not.toHaveBeenCalled();
  });
  it.each(["text/html", "image/svg+xml", "application/javascript", "application/octet-stream"])("rejects uploaded %s", async type => {
    const service = new ObjectStorageService();
    const object = file("1", type);
    vi.spyOn(service, "getObjectEntityFile").mockResolvedValue(object as never);
    await expect(service.associateObjectEntity("/objects/uploads/1/file", 1)).rejects.toThrow("Unsupported media type");
    expect(object.setMetadata).not.toHaveBeenCalled();
  });
  it("allows video only for a video-capable feature", async () => {
    const service = new ObjectStorageService();
    const object = file("1", "video/mp4");
    vi.spyOn(service, "getObjectEntityFile").mockResolvedValue(object as never);
    await expect(service.associateObjectEntity("/objects/uploads/1/video", 1)).rejects.toThrow();
    await expect(service.associateObjectEntity("/objects/uploads/1/video", 1, undefined, "video")).resolves.toBe("/objects/uploads/1/video");
  });
  it("skips foreign paths during account deletion but deletes owned objects", async () => {
    const service = new ObjectStorageService();
    const foreign = file("2");
    vi.spyOn(service, "getObjectEntityFile").mockResolvedValue(foreign as never);
    await service.deleteObjectEntityFile("/objects/uploads/2/file", 1);
    expect(foreign.delete).not.toHaveBeenCalled();
    const own = file("1");
    vi.mocked(service.getObjectEntityFile).mockResolvedValue(own as never);
    await service.deleteObjectEntityFile("/objects/uploads/1/file", 1);
    expect(own.delete).toHaveBeenCalled();
  });
  it("refuses a vault path belonging to another user before storage deletion", async () => {
    const service = new ObjectStorageService();
    vi.spyOn(service, "getPrivateObjectDir").mockReturnValue("/test-bucket/private");
    await expect(service.removeVaultFile("/test-bucket/private/vault/2/1/file", 1)).rejects.toThrow();
  });
});
describe("safe errors", () => {
  it("keeps internal 500 details in Sentry/logger, not the response", () => {
    const error = new Error("SELECT password FROM secret_table: database internals");
    const response = { headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() };
    globalErrorHandler(error, { method: "GET", url: "/api/test" } as never, response as never, vi.fn());
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({ error: "Something went wrong. Please try again." });
    expect(Sentry.captureException).toHaveBeenCalledWith(error, expect.any(Function));
  });
  it("preserves 4xx validation messages and does not report them as server errors", () => {
    const response = { headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() };
    globalErrorHandler(new HttpError(400, "Invalid date"), { method: "POST", url: "/api/test" } as never, response as never, vi.fn());
    expect(response.json).toHaveBeenCalledWith({ error: "Invalid date" });
  });
});
