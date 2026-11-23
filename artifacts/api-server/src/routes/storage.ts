import { Router, type IRouter, type Request, type Response } from "express";
import { Readable } from "stream";
import { db, mediaUploadsTable } from "@workspace/db";
import { uploadDeclaration } from "../lib/upload-limits";
import { inputPolicy } from "../middlewares/inputPolicy";
import {
  CleanupLegacyLetterUploadBody,
  CleanupLegacyLetterUploadResponse,
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { getObjectAclPolicy, ObjectPermission } from "../lib/objectAcl";
import { requireAuth, getUserId } from "../middlewares/auth";
import {
  collectionItemsTable,
  familyMembersTable,
  legacyLettersTable,
  lifeEventsTable,
  memoryCollectionsTable,
  messagesTable,
  peopleTable,
  pulsePostsTable,
  storyAnswersTable,
  usersTable,
  vaultItemsTable,
  voiceMemosTable,
} from "@workspace/db/schema";
import { eq, sql, and, gte } from "drizzle-orm";
import { hasObjectReference } from "../lib/upload-references";
import { HttpError } from "../lib/params";

const router: IRouter = Router({ caseSensitive: true });
const objectStorageService = new ObjectStorageService();

/**
 * POST /storage/uploads/request-url
 *
 * Request a presigned URL for file upload.
 * The client sends JSON metadata (name, size, contentType) — NOT the file.
 * Then uploads the file directly to the returned presigned URL.
 */
router.post("/storage/uploads/request-url", requireAuth, inputPolicy, async (req: Request, res: Response) => {
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }

  const limits = uploadDeclaration(parsed.data.size, parsed.data.contentType, parsed.data.feature, parsed.data.purpose);
  try {
    const { name, size, contentType } = parsed.data;

    const userId = getUserId(req);
    const result = await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`upload-urls:${userId}`}))`);
      const [count] = await tx.select({ count: sql<number>`count(*)::int` }).from(mediaUploadsTable)
        .where(and(eq(mediaUploadsTable.userId, userId), gte(mediaUploadsTable.createdAt, new Date(Date.now() - 3600_000))));
      if (count.count >= 60) throw new HttpError(429, "You've requested many uploads. Please try again in an hour.");
      const uploadURL = await objectStorageService.getObjectEntityUploadURL(userId, parsed.data.purpose);
      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
      await tx.insert(mediaUploadsTable).values({ userId, objectPath, declaredSize: size, ...limits });
      return { uploadURL, objectPath, metadata: { name, size, contentType } };
    });
    res.json(RequestUploadUrlResponse.parse(result));
  } catch (error) {
    req.log.error({ err: error }, "Error generating upload URL");
    throw error;
  }
});

/**
 * Delete a failed legacy-letter upload only if it is still unassociated.
 * The purpose-scoped upload path, non-Legacy association rejection, and
 * cross-entity database reference check protect existing media. An ACL owner
 * policy alone is not evidence that an object is unassociated.
 */
router.post("/storage/uploads/cleanup", requireAuth, inputPolicy, async (req: Request, res: Response) => {
  const parsed = CleanupLegacyLetterUploadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A valid objectPath is required" });
    return;
  }

  const userId = getUserId(req);
  const objectPath = parsed.data.objectPath;
  const letterUploadPrefix = `/objects/uploads/${userId}/legacy-letters/`;
  const objectId = objectPath.startsWith(letterUploadPrefix)
    ? objectPath.slice(letterUploadPrefix.length)
    : "";
  if (!objectId || objectId.includes("/") || objectPath.includes("..") || objectPath.includes("\\")) {
    res.status(400).json({ error: "This upload does not belong to the current user" });
    return;
  }

  try {
    if (await hasObjectReference(objectPath)) {
      res.status(409).json({ error: "This upload is already associated with saved media" });
      return;
    }

    try {
      const file = await objectStorageService.getObjectEntityFile(objectPath);
      const policy = await getObjectAclPolicy(file);
      if (policy && policy.owner !== String(userId)) {
        res.status(400).json({ error: "This upload does not belong to the current user" });
        return;
      }
      await objectStorageService.deleteObjectEntityFile(objectPath);
    } catch (error) {
      if (!(error instanceof ObjectNotFoundError)) throw error;
    }

    res.json(CleanupLegacyLetterUploadResponse.parse({ success: true }));
  } catch (error) {
    req.log.error({ err: error }, "Failed to clean up legacy-letter upload");
    throw error;
  }
});

/**
 * GET /storage/public-objects/*
 *
 * Serve public assets from PUBLIC_OBJECT_SEARCH_PATHS.
 * These are unconditionally public — no authentication or ACL checks.
 * IMPORTANT: Always provide this endpoint when object storage is set up.
 */
router.get("/storage/public-objects/*filePath", async (req: Request, res: Response) => {
  try {
    const raw = req.params.filePath;
    const filePath = Array.isArray(raw) ? raw.join("/") : raw;
    const file = await objectStorageService.searchPublicObject(filePath);
    if (!file) {
      res.status(404).json({ error: "File not found" });
      return;
    }

    const response = await objectStorageService.downloadObject(file);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));

    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    req.log.error({ err: error }, "Error serving public object");
    throw error;
  }
});

/**
 * GET /storage/objects/*
 *
 * Serve object entities from PRIVATE_OBJECT_DIR.
 * These are served from a separate path from /public-objects and can optionally
 * be protected with authentication or ACL checks based on the use case.
 */
router.get("/storage/objects/*path", requireAuth, async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join("/") : raw;
    const objectPath = `/objects/${wildcardPath}`;
    const objectFile = await objectStorageService.getObjectEntityFile(objectPath);

    const canAccess = await objectStorageService.canAccessObjectEntity({
      userId: String(getUserId(req)),
      objectFile,
      requestedPermission: ObjectPermission.READ,
    });
    if (!canAccess) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const response = await objectStorageService.downloadObject(objectFile);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));

    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      req.log.warn({ err: error }, "Object not found");
      res.status(404).json({ error: "Object not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving object");
    throw error;
  }
});

export default router;
