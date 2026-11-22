import { db } from "@workspace/db";
import { aiUsageTable, usersTable } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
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
    await tx.insert(aiUsageTable).values({ userId, date, feature }).onConflictDoNothing();
    const where = and(eq(aiUsageTable.userId, userId), eq(aiUsageTable.date, date), eq(aiUsageTable.feature, feature));
    const [usage] = await tx.select().from(aiUsageTable).where(where).for("update");
    if (feature !== "chat" && usage.cachedResponse && (!refresh || feature === "affirmation")) return usage.cachedResponse;
    if (usage.count >= AI_DAILY_LIMITS[feature]) throw new HttpError(429, feature === "affirmation"
      ? "Today's affirmation is unavailable or being prepared. Please use your saved affirmation and try again tomorrow."
      : `You've reached today's ${feature === "coach" ? "Coach insight" : "chat message"} limit. Come back tomorrow.`);
    await tx.update(aiUsageTable).set({ count: usage.count + 1, updatedAt: new Date() }).where(where);
    return null;
  });
}
export async function cacheAiResponse(userId: number, date: string, feature: AiFeature, response: Record<string, unknown>) {
  await db.update(aiUsageTable).set({ cachedResponse: response, updatedAt: new Date() }).where(and(eq(aiUsageTable.userId, userId), eq(aiUsageTable.date, date), eq(aiUsageTable.feature, feature)));
}
