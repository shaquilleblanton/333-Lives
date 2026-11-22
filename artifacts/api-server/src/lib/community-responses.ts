import { db } from "@workspace/db";
import { communityRsvpsTable, communityCalendarTable } from "@workspace/db/schema";
import { inArray, sql } from "drizzle-orm";
type Event = typeof communityCalendarTable.$inferSelect;
export async function withRsvps(events: Event[], userId: number) {
  if (!events.length) return [];
  const rows = await db.select({
    eventId: communityRsvpsTable.eventId,
    ownResponse: sql<string | null>`max(case when ${communityRsvpsTable.userId}=${userId} then ${communityRsvpsTable.status} end)`,
    confirmed: sql<number>`count(*) filter(where ${communityRsvpsTable.status}='confirmed')::int`,
    maybe: sql<number>`count(*) filter(where ${communityRsvpsTable.status} in ('maybe','pending'))::int`,
    declined: sql<number>`count(*) filter(where ${communityRsvpsTable.status}='declined')::int`,
  }).from(communityRsvpsTable).where(inArray(communityRsvpsTable.eventId, events.map(e => e.id))).groupBy(communityRsvpsTable.eventId);
  const map = new Map(rows.map(r => [r.eventId, r]));
  return events.map(e => {
    const r = map.get(e.id), ownResponse = r?.ownResponse ?? null;
    return { ...e, ownResponse, myResponse: ownResponse,
      status: e.userId === userId ? e.status : ownResponse === "maybe" ? "pending" : ownResponse ?? "pending",
      rsvpCounts: { confirmed: r?.confirmed ?? 0, maybe: r?.maybe ?? 0, declined: r?.declined ?? 0 } };
  });
}
