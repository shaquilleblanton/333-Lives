import { db } from "@workspace/db";
import { aiUsageTable, usersTable, aiCallReservationsTable } from "@workspace/db/schema";
import { and, eq, gte, sql } from "drizzle-orm";
import { HttpError } from "./params";
export const AI_SYSTEM_PROMPT = "You are an AI assistant in 333 Lives, not a human. Be warm, brief, truthful, and gentle with grief. Never invent facts about the user. Do not give medical, legal, or financial advice; recommend a qualified professional when appropriate. If self-harm, suicide, or crisis comes up, respond with care and encourage immediate support: in the US, call or text 988, the Suicide and Crisis Lifeline; elsewhere contact local crisis or emergency services. If there is immediate danger, contact emergency services. Do not present yourself as a therapist or a substitute for professional care.";
export const AI_DAILY_LIMITS = { affirmation: 1, coach: 3, chat: 30 } as const;
export type AiFeature = keyof typeof AI_DAILY_LIMITS;
export async function requireAiConsent(userId: number) {
  const [user] = await db.select({ enabled: usersTable.aiEnabled, consentAt: usersTable.aiConsentAt }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user?.consentAt) throw new HttpError(403, "AI consent required. Please review the AI consent card before using Coach.");
  if (!user.enabled) throw new HttpError(403, "AI is turned off. You can enable it in Profile.");
}
/** Reserve before contacting the provider, so concurrent requests cannot exceed the daily budget. */
export async function reserveAiCall(userId: number, date: string, feature: AiFeature, refresh = false) {
  await requireAiConsent(userId);
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ai-quota:${userId}:${feature}`}))`);
    await tx.insert(aiUsageTable).values({ userId, date, feature }).onConflictDoNothing();
    const where = and(eq(aiUsageTable.userId, userId), eq(aiUsageTable.date, date), eq(aiUsageTable.feature, feature));
    const [usage] = await tx.select().from(aiUsageTable).where(where).for("update");
    if (feature !== "chat" && usage.cachedResponse && (!refresh || feature === "affirmation")) return usage.cachedResponse;
    if (usage.count >= AI_DAILY_LIMITS[feature]) throw new HttpError(429, feature === "affirmation"
      ? "Today's affirmation is unavailable or being prepared. Please use your saved affirmation and try again tomorrow."
      : `You've reached today's ${feature === "coach" ? "Coach insight" : "chat message"} limit. Come back tomorrow.`);
    const now = new Date(), since = new Date(now.getTime() - 24 * 3600_000);
    const baseWhere = and(eq(aiCallReservationsTable.userId, userId), eq(aiCallReservationsTable.feature, feature));
    const [baseline] = await tx.select({ id: aiCallReservationsTable.id }).from(aiCallReservationsTable).where(and(baseWhere, eq(aiCallReservationsTable.baseline, "pre-ledger"))).limit(1);
    if (!baseline) {
      // Exact historical call times did not exist. Conservatively reserve recent
      // daily counters for 24h from transition, rather than granting a free reset.
      const [old] = await tx.select({ units: sql<number>`coalesce(sum(${aiUsageTable.count}),0)`.mapWith(Number) }).from(aiUsageTable)
        .where(and(eq(aiUsageTable.userId, userId), eq(aiUsageTable.feature, feature), gte(aiUsageTable.updatedAt, since)));
      await tx.insert(aiCallReservationsTable).values({ userId, feature, units: old.units, baseline: "pre-ledger", reservedAt: now });
    }
    const [rolling] = await tx.select({ used: sql<number>`coalesce(sum(${aiCallReservationsTable.units}),0)`.mapWith(Number) }).from(aiCallReservationsTable)
      .where(and(baseWhere, gte(aiCallReservationsTable.reservedAt, since)));
    if (rolling.used >= AI_DAILY_LIMITS[feature] * 2) throw new HttpError(429, "You've reached the 24-hour AI limit. Please try again later.");
    await tx.insert(aiCallReservationsTable).values({ userId, feature, reservedAt: now });
    await tx.update(aiUsageTable).set({ count: usage.count + 1, updatedAt: new Date() }).where(where);
    return null;
  });
}
export async function cacheAiResponse(userId: number, date: string, feature: AiFeature, response: Record<string, unknown>) {
  await db.update(aiUsageTable).set({ cachedResponse: response, updatedAt: new Date() }).where(and(eq(aiUsageTable.userId, userId), eq(aiUsageTable.date, date), eq(aiUsageTable.feature, feature)));
}
