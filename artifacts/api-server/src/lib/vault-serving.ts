import type { Request, Response } from "express";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { vaultDecryptStream } from "./vaultCrypto";
import { ObjectStorageService } from "./objectStorage";
import { mediaRange, selectPlaintextRange } from "./media-range";
import { mediaHeaders } from "./mediaTypes";
import { HttpError } from "./params";
import { MB } from "./upload-limits";

const active = new Map<number, number>();
export function acquireVaultStream(viewer: number) {
  const count = active.get(viewer) ?? 0;
  if (count >= 3) throw new HttpError(429, "Three Vault files are already opening. Please wait a moment and try again.");
  active.set(viewer, count + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const remaining = (active.get(viewer) ?? 1) - 1;
    if (remaining) active.set(viewer, remaining); else active.delete(viewer);
  };
}

/**
 * v1/v2 GCM authenticates only at EOF. Spool to a private temporary file, never
 * release unauthenticated plaintext, and never download/decrypt ciphertext twice.
 * Old files up to the former 200 MB ceiling remain readable without RAM buffering.
 */
export async function serveVaultFile(req: Request, res: Response, viewer: number,
  media: { path: string; owner: number; vaultId: number; contentType?: string | null; size?: number }, filename?: string) {
  const release = acquireVaultStream(viewer);
  const controller = new AbortController();
  // Even the temporary spool is encrypted; its one-use key never reaches disk.
  const temporaryKey = randomBytes(32), temporaryIv = randomBytes(16);
  const disconnect = () => { if (!res.writableFinished) controller.abort(); };
  res.once("close", disconnect);
  let directory: string | undefined;
  try {
    const file = await new ObjectStorageService().getVaultFile(media.path, media.owner, media.vaultId);
    const type = media.contentType ?? "application/octet-stream";
    res.set({ "Content-Type": type, "Cache-Control": "private, no-store", ...mediaHeaders(type) });
    if (filename) res.set("Content-Disposition", `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
    if (req.method === "HEAD") {
      if (media.size !== undefined) res.set("Content-Length", String(media.size));
      res.end(); return;
    }
    directory = await mkdtemp(join(tmpdir(), "333-vault-"));
    const path = join(directory, "authenticated");
    let bytes = 0;
    const limit = new Transform({ transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      done(bytes > 200 * MB ? new HttpError(413, "This legacy Vault file exceeds the supported size.") : null, chunk);
    } });
    await pipeline(file.createReadStream(), vaultDecryptStream(), limit, createCipheriv("aes-256-ctr", temporaryKey, temporaryIv),
      createWriteStream(path, { flags: "wx", mode: 0o600 }), { signal: controller.signal });
    const { size } = await stat(path);
    const range = mediaRange(req.headers.range, size);
    res.set({ "Accept-Ranges": "bytes", "Content-Length": String(range?.length ?? size) });
    if (range) res.status(206).set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    const decryptTemporary = createDecipheriv("aes-256-ctr", temporaryKey, temporaryIv);
    if (range) await pipeline(createReadStream(path), decryptTemporary, selectPlaintextRange(range.start, range.end), res, { signal: controller.signal });
    else await pipeline(createReadStream(path), decryptTemporary, res, { signal: controller.signal });
  } finally {
    res.off("close", disconnect);
    temporaryKey.fill(0);
    try { if (directory) await rm(directory, { recursive: true, force: true }); }
    finally { release(); }
  }
}
