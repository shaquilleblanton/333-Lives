import { parseIntParam } from "../lib/params";
import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import {
  memoryCollectionsTable,
  collectionItemsTable,
  insertMemoryCollectionSchema,
  insertCollectionItemSchema,
  vaultItemsTable,
} from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod/v4";
import { hasFamilyAccess } from "../lib/circle-access";

const router = Router({ caseSensitive: true });

// GET /memory-collections — list all collections for user
router.get("/memory-collections", async (req, res) => {
  const rows = await db
    .select()
    .from(memoryCollectionsTable)
    .where(eq(memoryCollectionsTable.userId, getUserId(req)));
  return res.json(rows);
});

// POST /memory-collections
router.post("/memory-collections", async (req, res) => {
  const parsed = insertMemoryCollectionSchema.safeParse({ ...req.body, userId: getUserId(req) });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const inserted = await db.insert(memoryCollectionsTable).values(parsed.data).returning();
  return res.status(201).json(inserted[0]);
});

// GET /memory-collections/:id
router.get("/memory-collections/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const rows = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, id), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (rows.length === 0) return res.status(404).json({ error: "Collection not found" });
  return res.json(rows[0]);
});

const updateCollectionSchema = insertMemoryCollectionSchema.pick({ name: true, description: true, coverUrl: true, isInMemory: true }).partial();

// PATCH /memory-collections/:id
router.patch("/memory-collections/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const parsed = updateCollectionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const updated = await db
    .update(memoryCollectionsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(memoryCollectionsTable.id, id), eq(memoryCollectionsTable.userId, getUserId(req))))
    .returning();
  if (updated.length === 0) return res.status(404).json({ error: "Collection not found" });
  return res.json(updated[0]);
});

// DELETE /memory-collections/:id
router.delete("/memory-collections/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  await db
    .delete(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, id), eq(memoryCollectionsTable.userId, getUserId(req))));
  return res.json({ success: true });
});

// GET /memory-collections/:id/items
router.get("/memory-collections/:id/items", async (req, res) => {
  const collectionId = parseIntParam(req.params.id, "id");
  // Verify ownership
  const coll = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, collectionId), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (coll.length === 0) return res.status(404).json({ error: "Collection not found" });

  const items = await db
    .select({ item: collectionItemsTable, mimeType: vaultItemsTable.mimeType })
    .from(collectionItemsTable)
    .leftJoin(vaultItemsTable, eq(vaultItemsTable.id, collectionItemsTable.vaultItemId))
    .where(eq(collectionItemsTable.collectionId, collectionId));
  items.sort((a, b) => a.item.sortOrder - b.item.sortOrder);
  return res.json(items.map(r => ({ ...r.item, mediaContentType: r.mimeType })));
});

// POST /memory-collections/:id/items
router.post("/memory-collections/:id/items", async (req, res) => {
  const collectionId = parseIntParam(req.params.id, "id");
  const coll = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, collectionId), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (coll.length === 0) return res.status(404).json({ error: "Collection not found" });

  let body = req.body;
  if (body.vaultItemId != null) {
    const id = z.number().int().positive().parse(body.vaultItemId);
    const [item] = await db.select().from(vaultItemsTable).where(eq(vaultItemsTable.id, id)).limit(1);
    if (!item?.fileUrl || (item.userId !== getUserId(req) && (item.visibility !== "family" || !(await hasFamilyAccess(getUserId(req), item.userId))))) return res.status(400).json({ error: "This Vault file is not available." });
    body = { ...body, mediaUrl: `vault:${id}`, type: item.mimeType?.startsWith("audio/") ? "voice" : "photo" };
  }
  const parsed = insertCollectionItemSchema.safeParse({ ...body, collectionId });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const inserted = await db.insert(collectionItemsTable).values(parsed.data).returning();
  return res.status(201).json(inserted[0]);
});

// PATCH /memory-collections/:id/items/:itemId
router.patch("/memory-collections/:id/items/:itemId", async (req, res) => {
  const collectionId = parseIntParam(req.params.id, "id");
  const itemId = parseIntParam(req.params.itemId, "itemId");
  const coll = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, collectionId), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (coll.length === 0) return res.status(404).json({ error: "Collection not found" });

  const parsed = z.object({
    caption: z.string().max(2000).nullable().optional(),
    sortOrder: z.number().int().min(0).max(2147483647).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const patch = parsed.data;
  if (Object.keys(patch).length === 0) {
    const [item] = await db.select().from(collectionItemsTable).where(and(eq(collectionItemsTable.id, itemId), eq(collectionItemsTable.collectionId, collectionId))).limit(1);
    if (!item) return res.status(404).json({ error: "Item not found" });
    return res.json(item);
  }

  const updated = await db
    .update(collectionItemsTable)
    .set(patch)
    .where(and(eq(collectionItemsTable.id, itemId), eq(collectionItemsTable.collectionId, collectionId)))
    .returning();
  if (updated.length === 0) return res.status(404).json({ error: "Item not found" });
  return res.json(updated[0]);
});

// DELETE /memory-collections/:id/items/:itemId
router.delete("/memory-collections/:id/items/:itemId", async (req, res) => {
  const collectionId = parseIntParam(req.params.id, "id");
  const itemId = parseIntParam(req.params.itemId, "itemId");
  const coll = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, collectionId), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (coll.length === 0) return res.status(404).json({ error: "Collection not found" });
  await db
    .delete(collectionItemsTable)
    .where(and(eq(collectionItemsTable.id, itemId), eq(collectionItemsTable.collectionId, collectionId)));
  return res.json({ success: true });
});

// POST /memory-collections/:id/items/reorder — bulk sortOrder update
router.post("/memory-collections/:id/items/reorder", async (req, res) => {
  const collectionId = parseIntParam(req.params.id, "id");
  const coll = await db
    .select()
    .from(memoryCollectionsTable)
    .where(and(eq(memoryCollectionsTable.id, collectionId), eq(memoryCollectionsTable.userId, getUserId(req))))
    .limit(1);
  if (coll.length === 0) return res.status(404).json({ error: "Collection not found" });

  const raw = req.body.orderedIds;
  if (!Array.isArray(raw) || !raw.every((v: unknown) => typeof v === "number" && Number.isInteger(v))) {
    return res.status(400).json({ error: "orderedIds must be an array of integers" });
  }
  const orderedIds: number[] = raw;

  await Promise.all(
    orderedIds.map((id: number, index: number) =>
      db
        .update(collectionItemsTable)
        .set({ sortOrder: index })
        .where(and(eq(collectionItemsTable.id, id), eq(collectionItemsTable.collectionId, collectionId)))
    )
  );
  return res.json({ success: true });
});

export default router;
