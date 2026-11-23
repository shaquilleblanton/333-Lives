import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import {
  aiConversationsTable,
  aiMessagesTable,
  habitsTable,
  habitCheckinsTable,
  intentionsTable,
  goalsTable,
  usersTable,
  affirmationsTable,
} from "@workspace/db/schema";
import { eq, and, desc, gte, inArray } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { getTodayDate } from "../lib/date";
import { habitCheckinsByUser, presentHabit } from "../lib/habit-responses";
import { AI_SYSTEM_PROMPT, reserveAiCall, cacheAiResponse, requireAiConsent } from "../lib/ai-policy";
import { getIntentionStreak } from "../lib/intention-streaks";
import * as Sentry from "@sentry/node";
import { z } from "zod/v4";

const router = Router({ caseSensitive: true });
router.get("/ai/settings", async (req, res) => {
  const [settings] = await db.select({ enabled: usersTable.aiEnabled, consentAt: usersTable.aiConsentAt }).from(usersTable).where(eq(usersTable.id, getUserId(req)));
  return res.json(settings);
});
router.put("/ai/settings", async (req, res) => {
  const input = z.object({ enabled: z.boolean().optional(), consent: z.boolean().optional() }).parse(req.body);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, getUserId(req)));
  const consentAt = input.consent === false ? null : input.consent === true ? user.aiConsentAt ?? new Date() : user.aiConsentAt;
  const enabled = input.consent === false ? false : input.enabled ?? user.aiEnabled;
  if (enabled && !consentAt) return res.status(403).json({ code: "AI_CONSENT_REQUIRED", error: "Please review the AI consent card first." });
  const [result] = await db.update(usersTable).set({ aiConsentAt: consentAt, aiEnabled: enabled }).where(eq(usersTable.id, user.id)).returning({ enabled: usersTable.aiEnabled, consentAt: usersTable.aiConsentAt });
  return res.json(result);
});

// ─── Conversations ────────────────────────────────────────────────────────────

router.get("/anthropic/conversations", async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(aiConversationsTable)
    .where(eq(aiConversationsTable.userId, userId))
    .orderBy(desc(aiConversationsTable.createdAt));
  return res.json(rows);
});

router.post("/anthropic/conversations", async (req, res) => {
  const userId = getUserId(req);
  await requireAiConsent(userId);
  const { title } = req.body;
  if (!title || typeof title !== "string") {
    return res.status(400).json({ error: "title is required" });
  }
  const [conv] = await db
    .insert(aiConversationsTable)
    .values({ userId, title: title.trim() })
    .returning();
  return res.status(201).json(conv);
});

router.get("/anthropic/conversations/:id", async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [conv] = await db
    .select()
    .from(aiConversationsTable)
    .where(and(eq(aiConversationsTable.id, id), eq(aiConversationsTable.userId, userId)));
  if (!conv) return res.status(404).json({ error: "Conversation not found" });

  const msgs = await db
    .select()
    .from(aiMessagesTable)
    .where(eq(aiMessagesTable.conversationId, id))
    .orderBy(aiMessagesTable.createdAt);

  return res.json({ ...conv, messages: msgs });
});

router.delete("/anthropic/conversations/:id", async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const deleted = await db
    .delete(aiConversationsTable)
    .where(and(eq(aiConversationsTable.id, id), eq(aiConversationsTable.userId, userId)))
    .returning();
  if (deleted.length === 0) return res.status(404).json({ error: "Conversation not found" });
  return res.status(204).send();
});

// ─── Messages (SSE streaming) ─────────────────────────────────────────────────

router.get("/anthropic/conversations/:id/messages", async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [conv] = await db
    .select()
    .from(aiConversationsTable)
    .where(and(eq(aiConversationsTable.id, id), eq(aiConversationsTable.userId, userId)));
  if (!conv) return res.status(404).json({ error: "Conversation not found" });

  const msgs = await db
    .select()
    .from(aiMessagesTable)
    .where(eq(aiMessagesTable.conversationId, id))
    .orderBy(aiMessagesTable.createdAt);
  return res.json(msgs);
});

router.post("/anthropic/conversations/:id/messages", async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const { content } = req.body;
  if (!content || typeof content !== "string") {
    return res.status(400).json({ error: "content is required" });
  }
  if (!content.trim() || content.length > 4000) return res.status(400).json({ error: "Please send between 1 and 4,000 characters." });

  // Verify conversation belongs to user
  const [conv] = await db
    .select()
    .from(aiConversationsTable)
    .where(and(eq(aiConversationsTable.id, id), eq(aiConversationsTable.userId, userId)));
  if (!conv) return res.status(404).json({ error: "Conversation not found" });

  await reserveAiCall(userId, getTodayDate(req), "chat");
  // Save user message
  await db
    .insert(aiMessagesTable)
    .values({ conversationId: id, role: "user", content: content.trim() });

  // Fetch full history for context
  const history = await db
    .select()
    .from(aiMessagesTable)
    .where(eq(aiMessagesTable.conversationId, id))
    .orderBy(desc(aiMessagesTable.createdAt), desc(aiMessagesTable.id)).limit(20);

  const chatMessages = history.reverse().map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));
  while (chatMessages[0]?.role === "assistant") chatMessages.shift();

  // Stream response
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";
  const controller = new AbortController();
  const disconnect = () => { if (!res.writableFinished) controller.abort(); };
  res.once("close", disconnect);
  req.once("aborted", disconnect);

  try {
    if (res.destroyed) controller.abort();
    const stream = anthropic.messages.stream({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: AI_SYSTEM_PROMPT,
      messages: chatMessages,
    }, { signal: controller.signal });

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        fullResponse += event.delta.text;
        res.write(`data: ${JSON.stringify({ content: event.delta.text })}\n\n`);
      }
    }

    if (controller.signal.aborted) return;
    // Save assistant reply
    await db
      .insert(aiMessagesTable)
      .values({ conversationId: id, role: "assistant", content: fullResponse });

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    if (controller.signal.aborted) return;
    Sentry.captureException(err, { tags: { feature: "ai-chat" } });
    req.log.error({ err }, "AI chat stream failed");
    res.write(`data: ${JSON.stringify({ error: "Coach couldn't reply. Please try again later." })}\n\n`);
  } finally {
    res.off("close", disconnect);
    req.off("aborted", disconnect);
    if (!res.destroyed) res.end();
  }
  return;
});

// ─── Life Coach Insights ──────────────────────────────────────────────────────

router.get("/anthropic/coach", async (req, res) => {
  const userId = getUserId(req);
  const today = getTodayDate(req);
  const cached = await reserveAiCall(userId, today, "coach", req.query.refresh === "true");
  if (cached) return res.json(cached);

  // Gather user context in parallel
  const [userRows, habits, recentCheckins, todayIntentions, goals] =
    await Promise.all([
      db
        .select({
          name: usersTable.name,
          streakDays: usersTable.streakDays,
        })
        .from(usersTable)
        .where(eq(usersTable.id, userId))
        .limit(1),
      db
        .select()
        .from(habitsTable)
        .where(eq(habitsTable.userId, userId))
        .orderBy(desc(habitsTable.currentStreak)),
      habitCheckinsByUser(userId, today),
      db
        .select()
        .from(intentionsTable)
        .where(and(eq(intentionsTable.userId, userId), eq(intentionsTable.date, today))),
      db
        .select()
        .from(goalsTable)
        .where(and(eq(goalsTable.userId, userId), eq(goalsTable.isCompleted, false)))
        .limit(5),
    ]);

  const user = userRows[0];
  const streakDays = (await getIntentionStreak(userId, today)).currentStreak;
  const userName = user?.name ?? "friend";

  // Build context string for Claude
  const habitsSummary =
    habits.length > 0
      ? habits.map(h => presentHabit(h, recentCheckins.get(h.id) ?? [], today)).sort((a, b) => b.currentStreak - a.currentStreak)
          .slice(0, 5)
          .map(
            (h) =>
              `• ${h.name} (streak: ${h.currentStreak} days, total: ${h.totalCheckins} check-ins)`
          )
          .join("\n")
      : "No habits tracked yet.";

  const completedIntentions = todayIntentions.filter((i) => i.isCompleted).length;
  const intentionsSummary =
    todayIntentions.length > 0
      ? `${completedIntentions}/${todayIntentions.length} intentions completed today`
      : "No intentions set for today.";

  const goalsSummary =
    goals.length > 0
      ? goals.map((g) => `• ${g.title} (${g.progress}% progress)`).join("\n")
      : "No active goals.";

  const prompt = `You are a warm, insightful personal life coach. Based on ${userName}'s current progress, write a brief, personalized coaching insight (2-3 short paragraphs). Be specific, encouraging, and actionable. Do not be generic.

Their data today:
- 333 streak: ${streakDays} days
- Active habits:\n${habitsSummary}
- Active goals:\n${goalsSummary}

Write a personal message to ${userName} directly (use "you"). Focus on what's working, what could use attention, and one concrete suggestion for today.`;

  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 400,
      system: AI_SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
    });

    const block = message.content[0];
    const insights = block.type === "text" ? block.text : "";

    const response = {
      insights,
      streakDays,
      habitsSummary,
      intentionsSummary,
    };
    await cacheAiResponse(userId, today, "coach", response);
    return res.json(response);
  } catch (err) {
    Sentry.captureException(err, { tags: { feature: "ai-coach" } });
    throw err;
  }
});

// ─── AI Affirmations ──────────────────────────────────────────────────────────

router.post("/anthropic/affirmations/generate", async (req, res) => {
  const userId = getUserId(req);
  const today = getTodayDate(req);
  const cached = await reserveAiCall(userId, today, "affirmation");
  if (cached) return res.json(cached);

  const [userRows, goals, activeHabits] = await Promise.all([
    db
      .select({ name: usersTable.name, streakDays: usersTable.streakDays })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1),
    db
      .select({ title: goalsTable.title, category: goalsTable.category })
      .from(goalsTable)
      .where(and(eq(goalsTable.userId, userId), eq(goalsTable.isCompleted, false)))
      .limit(5),
    db
      .select({ name: habitsTable.name }).from(habitsTable).where(eq(habitsTable.userId, userId)).limit(5),
  ]);

  const user = userRows[0];
  const userName = user?.name ?? "friend";
  const streakDays = (await getIntentionStreak(userId, today)).currentStreak;

  const goalsList =
    goals.length > 0
      ? goals.map((g) => `• ${g.title} (${g.category})`).join("\n")
      : "General growth and wellbeing";

  const habitsList = activeHabits.map(h => h.name).join(", ") || "No habits set yet";

  const prompt = `Write ONE powerful, personalized affirmation for ${userName}. 

Context:
- Their current 333 streak: ${streakDays} days
- Their active goals:\n${goalsList}
- Their habits: ${habitsList}

Rules:
- Write exactly one affirmation (1-2 sentences max)
- Start with "I" 
- Make it specific to their actual goals and habits, without inventing details
- Make it empowering, present-tense, and genuine
- Do NOT include quotes, labels, or any extra text — just the affirmation itself`;

  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 150,
      system: AI_SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
    });

    const block = message.content[0];
    const text = block.type === "text" ? block.text.trim() : "";

    if (!text) throw new Error("AI returned an empty affirmation");
    const [saved] = await db.insert(affirmationsTable).values({ userId, date: today, text }).returning();
    const response = { text, id: saved.id, saved: true };
    await cacheAiResponse(userId, today, "affirmation", response);
    return res.json(response);
  } catch (err) {
    Sentry.captureException(err, { tags: { feature: "ai-affirmation" } });
    throw err;
  }
});

export default router;
