import type { RequestHandler } from "express";
import { mediaAccess, type MediaReference } from "../lib/media-access";
import { getUserId } from "./auth";
import { decryptVaultText } from "../lib/vaultCrypto";

/** Routes have already authorized these records. Storage ACLs are rechecked on playback. */
export const mediaResponses: RequestHandler = (req, res, next) => {
  const send = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode >= 400 || !body) return send(body);
    const viewer = getUserId(req);
    const path = req.path;
    function decorate(input: unknown): unknown {
      if (Array.isArray(input)) return input.map(decorate);
      if (!input || typeof input !== "object") return input;
      const row = { ...input } as Record<string, unknown>;
      if (typeof row.id !== "number") return row;
      const add = (resource: MediaReference["resource"], field: string, source: unknown, id = row.id as number) => {
        if (typeof source === "string" && source.startsWith("/objects/")) row[field] = mediaAccess({ resource, id }, viewer).url;
      };
      if (path.startsWith("/voice-memos")) add("memo", "playbackUrl", row.objectPath);
      if (path.startsWith("/people")) add("person", "photoAccessUrl", row.photoUrl);
      if (path.startsWith("/family-members")) add("family-member", "photoAccessUrl", row.photoUrl);
      if (path.startsWith("/story-answers")) add("story-answer", "audioAccessUrl", row.audioUrl);
      if (path.startsWith("/legacy-letters")) add("legacy-letter", "mediaAccessUrl", row.mediaUrl);
      if (path.startsWith("/memory-collections")) {
        if (/\/items(?:\/|$)/.test(path)) {
          if (row.vaultItemId) row.mediaAccessUrl = mediaAccess({ resource: "collection-item", id: row.id }, viewer).url;
          else add("collection-item", "mediaAccessUrl", row.mediaUrl);
        } else add("collection", "coverAccessUrl", row.coverUrl);
      }
      if (path.startsWith("/life-events") && Array.isArray(row.mediaUrls)) row.mediaUrls = row.mediaUrls.map((media: Record<string, unknown>, index) => ({
        ...media, ...(typeof media.objectPath === "string" && media.objectPath.startsWith("/objects/")
          ? { accessUrl: mediaAccess({ resource: "life-event", id: row.id as number, index }, viewer).url } : {}),
      }));
      if (path.startsWith("/pulse/")) {
        add("pulse-post", "mediaAccessUrl", row.mediaUrl);
        if (typeof row.mediaUrl === "string" && row.mediaUrl.startsWith("/pulse/posts/")) row.mediaAccessUrl = mediaAccess({ resource: "pulse-post", id: row.id }, viewer).url;
        if (typeof row.userId === "number") add("avatar", "authorAvatarAccessUrl", row.authorAvatarUrl, row.userId);
      }
      if (path === "/users/me") add("avatar", "avatarAccessUrl", row.avatarUrl);
      if (path.startsWith("/vault") && (row.fileUrl || row.mimeType)) row.fileAccessUrl = mediaAccess({ resource: "vault", id: row.id }, viewer).url;
      if (/^\/vault(?:\/\d+(?:\/upload)?)?\/?$/.test(path) && row.userId === viewer && typeof row.content === "string") row.content = decryptVaultText(row.content);
      return row;
    }
    return send(decorate(body));
  };
  next();
};
