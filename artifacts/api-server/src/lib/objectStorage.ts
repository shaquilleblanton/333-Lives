import { Storage, File } from "@google-cloud/storage";
import { Readable } from "stream";
import { randomUUID } from "crypto";
import { db, mediaUploadsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { mediaSizeLimit } from "./upload-limits";
import { HttpError } from "./params";
import { isAllowedMediaType, mediaHeaders } from "./mediaTypes";
import {
  ObjectAclPolicy,
  ObjectPermission,
  canAccessObject,
  canClaimObject,
  getObjectAclPolicy,
  setObjectAclPolicy,
} from "./objectAcl";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export class ObjectStorageService {
  constructor() {}
  /** Server-allocated namespace: includes unreferenced uploads and old Vault versions. */
  async deleteUserUploads(userId: number): Promise<void> {
    if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("Invalid storage owner");
    await this.deletePrivatePrefix(`uploads/${userId}/`);
    await this.deletePrivatePrefix(`vault/${userId}/`);
  }
  async deleteVaultItemFiles(userId: number, itemId: number): Promise<void> {
    if (![userId, itemId].every(id => Number.isSafeInteger(id) && id > 0)) throw new Error("Invalid Vault owner");
    await this.deletePrivatePrefix(`vault/${userId}/${itemId}/`);
  }
  private async deletePrivatePrefix(suffix: string): Promise<void> {
    const { bucketName, objectName } = parseObjectPath(`${this.getPrivateObjectDir().replace(/\/$/, "")}/${suffix}`);
    for await (const file of objectStorageClient.bucket(bucketName).getFilesStream({ prefix: objectName })) {
      if (!file.name.startsWith(objectName)) throw new Error("Unexpected object outside deletion prefix");
      await file.delete({ ignoreNotFound: true });
    }
  }

  // ── Vault-specific helpers ─────────────────────────────────────────────────

  /**
   * Store an encrypted Buffer for a vault document.
   * Returns the full GCS path stored as file_url on the vault item.
   */
  async saveVaultFile(
    userId: number,
    itemId: number,
    filename: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    // Sanitise filename — no path traversal
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 200);
    // Include a UUID so every upload gets an immutable, unique object key.
    // Same-filename replacements write to a different key, so the old object
    // is never silently overwritten before the DB update succeeds.
    const uploadId = randomUUID();
    const subPath = `vault/${userId}/${itemId}/${uploadId}_${safeName}`;
    const fullPath = `${privateObjectDir.replace(/\/$/, "")}/${subPath}`;
    const { bucketName, objectName } = parseObjectPath(fullPath);
    const bucket = objectStorageClient.bucket(bucketName);
    await bucket.file(objectName).save(buffer, {
      contentType: "application/octet-stream", // always octet-stream — content is encrypted
      resumable: false,
      metadata: { originalContentType: contentType },
    });
    return fullPath;
  }

  /**
   * Download a vault file as a raw Buffer (still encrypted).
   * Caller is responsible for decryption.
   */
  async loadVaultFile(filePath: string, userId?: number, itemId?: number): Promise<{ data: Buffer; originalContentType?: string }> {
    this.assertVaultPath(filePath, userId, itemId);
    const { bucketName, objectName } = parseObjectPath(filePath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);
    const [exists] = await file.exists();
    if (!exists) throw new ObjectNotFoundError();
    const [[data], [metadata]] = await Promise.all([file.download(), file.getMetadata()]);
    const originalContentType = (metadata?.metadata as Record<string, string> | undefined)?.originalContentType;
    return { data, originalContentType };
  }

  async getVaultFile(filePath: string, userId: number, itemId: number): Promise<File> {
    this.assertVaultPath(filePath, userId, itemId);
    const { bucketName, objectName } = parseObjectPath(filePath);
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    const [exists] = await file.exists();
    if (!exists) throw new ObjectNotFoundError();
    const [metadata] = await file.getMetadata();
    return metadata.generation ? objectStorageClient.bucket(bucketName).file(objectName, { generation: String(metadata.generation) }) : file;
  }

  /**
   * Delete a vault file from GCS. Silently ignores missing files.
   */
  async deleteVaultFile(filePath: string, userId?: number, itemId?: number): Promise<void> {
    await this.removeVaultFile(filePath, userId, itemId);
  }

  /** Removes an encrypted vault object, propagating non-not-found failures. */
  async removeVaultFile(filePath: string, userId?: number, itemId?: number): Promise<void> {
    this.assertVaultPath(filePath, userId, itemId);
    const { bucketName, objectName } = parseObjectPath(filePath);
    const bucket = objectStorageClient.bucket(bucketName);
    await bucket.file(objectName).delete({ ignoreNotFound: true });
  }

  getPublicObjectSearchPaths(): Array<string> {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
    const paths = Array.from(
      new Set(
        pathsStr
          .split(",")
          .map((path) => path.trim())
          .filter((path) => path.length > 0)
      )
    );
    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Create a bucket in 'Object Storage' " +
          "tool and set PUBLIC_OBJECT_SEARCH_PATHS env var (comma-separated paths)."
      );
    }
    return paths;
  }

  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }
    return dir;
  }

  async searchPublicObject(filePath: string): Promise<File | null> {
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullPath = `${searchPath}/${filePath}`;

      const { bucketName, objectName } = parseObjectPath(fullPath);
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(objectName);

      const [exists] = await file.exists();
      if (exists) {
        return file;
      }
    }

    return null;
  }

  async downloadObject(file: File, cacheTtlSec: number = 3600): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const isPublic = aclPolicy?.visibility === "public";

    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    const headers: Record<string, string> = {
      ...mediaHeaders(String(metadata.contentType ?? "application/octet-stream")),
      "Content-Type": (metadata.contentType as string) || "application/octet-stream",
      "Cache-Control": `${isPublic ? "public" : "private"}, max-age=${cacheTtlSec}`,
    };
    if (metadata.size) {
      headers["Content-Length"] = String(metadata.size);
    }

    return new Response(webStream, { headers });
  }

  async getObjectEntityUploadURL(
    userId: number,
    purpose?: "legacy-letter",
  ): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }

    const objectId = randomUUID();
    const purposePath = purpose === "legacy-letter" ? "/legacy-letters" : "";
    const fullPath = `${privateObjectDir.replace(/\/$/, "")}/uploads/${userId}${purposePath}/${objectId}`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    return signObjectURL({
      bucketName,
      objectName,
      method: "PUT",
      ttlSec: 900,
    });
  }

  async getObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith("/objects/")) {
      throw new ObjectNotFoundError();
    }

    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join("/");
    if (entityId.includes("..") || entityId.startsWith("/") || entityId.includes("\\")) {
      throw new ObjectNotFoundError();
    }
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) {
      entityDir = `${entityDir}/`;
    }
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const objectFile = bucket.file(objectName);
    const [exists] = await objectFile.exists();
    if (!exists) {
      throw new ObjectNotFoundError();
    }
    return objectFile;
  }

  /**
   * Remove an entity upload stored under PRIVATE_OBJECT_DIR. Missing objects are
   * treated as already removed; callers can log other failures and continue
   * their database operation safely.
   */
  async deleteObjectEntityFile(rawPath: string, userId?: number): Promise<void> {
    const objectPath = this.normalizeObjectEntityPath(rawPath);
    if (!objectPath.startsWith("/objects/")) return;

    try {
      const file = await this.getObjectEntityFile(objectPath);
      if (userId !== undefined) {
        const policy = await getObjectAclPolicy(file);
        // An account's row reference is not proof of object ownership.
        if (policy?.owner !== String(userId) &&
            !(objectPath.startsWith(`/objects/uploads/${userId}/`) && !policy)) return;
      }
      await file.delete({ ignoreNotFound: true });
    } catch (error) {
      if (error instanceof ObjectNotFoundError) return;
      throw error;
    }
  }

  normalizeObjectEntityPath(rawPath: string): string {
    if (!rawPath.startsWith("https://storage.googleapis.com/")) {
      return rawPath;
    }

    const url = new URL(rawPath);
    const rawObjectPath = url.pathname;

    let objectEntityDir = this.getPrivateObjectDir();
    if (!objectEntityDir.endsWith("/")) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!rawObjectPath.startsWith(objectEntityDir)) {
      return rawObjectPath;
    }

    const entityId = rawObjectPath.slice(objectEntityDir.length);
    return `/objects/${entityId}`;
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    aclPolicy: ObjectAclPolicy
  ): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);
    if (!normalizedPath.startsWith("/")) {
      return normalizedPath;
    }

    const objectFile = await this.getObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, aclPolicy);
    return normalizedPath;
  }

  /** Associate an upload without allowing one user to claim another's object. */
  async associateObjectEntity(
    rawPath: string,
    userId: number,
    purpose?: "legacy-letter",
    kind: import("./mediaTypes").MediaKind = "media",
  ): Promise<string> {
    const normalized = this.normalizeObjectEntityPath(rawPath);
    if (!normalized.startsWith("/objects/")) throw new ObjectNotFoundError();
    const ownerPrefix = `/objects/uploads/${userId}/`;
    const letterUploadPrefix = `${ownerPrefix}legacy-letters/`;
    const isLegacyLetterUpload = normalized.startsWith(letterUploadPrefix);
    if ((purpose === "legacy-letter") !== isLegacyLetterUpload) {
      throw new Error("Upload purpose does not match the requested media entity");
    }
    return db.transaction(async tx => {
    const [declaration] = await tx.select().from(mediaUploadsTable).where(and(eq(mediaUploadsTable.objectPath, normalized), eq(mediaUploadsTable.userId, userId))).for("update");
    if (declaration?.cleanupClaimedAt) throw new HttpError(409, "This unused upload has expired. Please upload it again.");
    const file = await this.getObjectEntityFile(normalized);
    const [metadata] = await file.getMetadata();
    if (!isAllowedMediaType(String(metadata.contentType ?? ""), kind) &&
        !(purpose === "legacy-letter" && kind === "media" && isAllowedMediaType(String(metadata.contentType ?? ""), "video"))) {
      throw new Error("Unsupported media type");
    }
    const policy = await getObjectAclPolicy(file);
    if ((!normalized.startsWith(ownerPrefix) && !(await canClaimObject(file, String(userId)))) ||
        (policy && policy.owner !== String(userId))) {
      throw new Error("Object belongs to another user");
    }
    const actualSize = Number(metadata.size);
    const maxSize = Math.min(mediaSizeLimit(String(metadata.contentType ?? "")), declaration?.maxSize ?? Infinity, declaration?.declaredSize ?? Infinity);
    if (!Number.isSafeInteger(actualSize) || actualSize < 1) throw new Error("Unable to verify uploaded file size");
    if (actualSize > maxSize) {
      await file.delete({ ignoreNotFound: true });
      throw new HttpError(413, "The uploaded file exceeds the size limit and has been removed.");
    }
    if (declaration && String(metadata.contentType ?? "").split(";")[0].trim().toLowerCase() !== declaration.contentType) {
      throw new HttpError(400, "The uploaded file type does not match its declaration.");
    }
    if (!policy || policy.owner === String(userId)) {
      await setObjectAclPolicy(file, { owner: String(userId), visibility: "private" });
    }
    if (declaration) await tx.update(mediaUploadsTable).set({ attachedAt: declaration.attachedAt ?? new Date() }).where(eq(mediaUploadsTable.id, declaration.id));
    return normalized;
    });
  }

  private assertVaultPath(filePath: string, userId?: number, itemId?: number): void {
    const configured = parseObjectPath(this.getPrivateObjectDir());
    const parsed = parseObjectPath(filePath);
    if (parsed.bucketName !== configured.bucketName || !parsed.objectName.startsWith(`${configured.objectName.replace(/\/$/, "")}/vault/`)) {
      throw new ObjectNotFoundError();
    }
    if (userId !== undefined && !parsed.objectName.startsWith(`${configured.objectName.replace(/\/$/, "")}/vault/${userId}/`)) {
      throw new ObjectNotFoundError();
    }
    if (itemId !== undefined && !parsed.objectName.startsWith(`${configured.objectName.replace(/\/$/, "")}/vault/${userId}/${itemId}/`)) {
      throw new ObjectNotFoundError();
    }
  }

  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    objectFile: File;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }
}

function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  if (!path.startsWith("/")) {
    path = `/${path}`;
  }
  const pathParts = path.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");

  return {
    bucketName,
    objectName,
  };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`
    );
  }

  const { signed_url: signedURL } = (await response.json()) as {
    signed_url: string;
  };
  return signedURL;
}
