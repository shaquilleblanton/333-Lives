import { Router } from "express";
import { pipeline } from "node:stream/promises";
import { getUserId, requireAuth } from "../middlewares/auth";
import { mediaReferenceSchema, mediaAccess, readMediaToken, resolveMedia } from "../lib/media-access";
import { ObjectStorageService } from "../lib/objectStorage";
import { ObjectPermission, getObjectAclPolicy } from "../lib/objectAcl";
import { mediaHeaders } from "../lib/mediaTypes";
import { serveVaultFile } from "../lib/vault-serving";
import { mediaViewerRateLimit } from "../middlewares/mediaRateLimit";
import { HttpError } from "../lib/params";
import { mediaRange } from "../lib/media-range";

const router = Router({ caseSensitive: true });
const storage = new ObjectStorageService();
router.get("/media/stream", mediaViewerRateLimit, async (req, res) => {
  const claims = readMediaToken(typeof req.query.token === "string" ? req.query.token : "");
  // Recheck current membership and blocks: removal revokes even unexpired URLs.
  const media = await resolveMedia(claims, claims.viewer, { unlockedMessage: claims.unlockedMessage });
  if (media.vaultId) {
    await serveVaultFile(req, res, claims.viewer, { ...media, vaultId: media.vaultId });
    return;
  }
  const file = await storage.getObjectEntityFile(media.path);
  const policy = await getObjectAclPolicy(file);
  if ((policy && policy.owner !== String(media.owner)) ||
      (!policy && !media.path.startsWith(`/objects/uploads/${media.owner}/`)) ||
      !(await storage.canAccessObjectEntity({ userId: String(media.owner), objectFile: file, requestedPermission: ObjectPermission.READ }))) {
    throw new HttpError(403, "Media ownership could not be verified.");
  }
  const [metadata] = await file.getMetadata();
  const type = String(metadata.contentType ?? "application/octet-stream");
  const range = mediaRange(req.headers.range, Number(metadata.size));
  res.set({ "Content-Type": type, "Cache-Control": "private, no-store", ...mediaHeaders(type) });
  if (metadata.size) res.setHeader("Content-Length", String(metadata.size));
  res.setHeader("Accept-Ranges", "bytes");
  if (range) res.status(206).set({ "Content-Range": `bytes ${range.start}-${range.end}/${range.size}`, "Content-Length": String(range.length) });
  if (req.method === "HEAD") return res.end();
  await pipeline(file.createReadStream(range ? { start: range.start, end: range.end } : undefined), res);
  return;
});
router.post("/media/access", requireAuth, async (req, res) => {
  const reference = mediaReferenceSchema.parse(req.body);
  await resolveMedia(reference, getUserId(req), { request: req });
  return res.json(mediaAccess(reference, getUserId(req), Date.now(), reference.resource === "message"));
});
export default router;
