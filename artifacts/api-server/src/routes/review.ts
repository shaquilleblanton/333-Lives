import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { getTodayDate, getLocalYearRange } from "../lib/date";
import { getIntentionStreak } from "../lib/intention-streaks";

const router = Router({ caseSensitive: true });
const STOP_WORDS = ["the","and","that","this","with","have","been","from","about","they","their","would","could","should","just","like","more","also","there","your","them","very","feel","felt","today","time","know","want","think","going","make","some","year","really","even","back","still","here","good"];
router.get("/review/:year", async (req, res) => {
  const year = Number(req.params.year), userId = getUserId(req);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return res.status(400).json({ error: "Invalid year" });
  const from = `${year}-01-01`, to = `${year}-12-31`, range = getLocalYearRange(req, year);
  const start = range.start.toISOString(), end = range.end.toISOString();
  const [countsResult, streak, datesResult, moodsResult, wordsResult, peopleResult] = await Promise.all([
    db.execute(sql`select
      (select count(*)::int from intentions where user_id=${userId} and is_completed and date between ${from} and ${to}) as intentions_completed,
      (select count(*)::int from gratitude_entries where user_id=${userId} and date between ${from} and ${to}) as gratitude_entries,
      (select count(*)::int from habit_checkins c join habits h on h.id=c.habit_id where h.user_id=${userId} and c.date between ${from} and ${to}) as habit_checkins,
      (select count(*)::int from goals where user_id=${userId} and completed_at between ${start} and ${end}) as goals_completed,
      (select count(*)::int from life_events where user_id=${userId} and created_at between ${start} and ${end}) as life_events,
      (select count(*)::int from legacy_letters where user_id=${userId} and created_at between ${start} and ${end}) as letters,
      (select count(*)::int from messages where user_id=${userId} and created_at between ${start} and ${end}) as messages,
      (select count(*)::int from vault_items where user_id=${userId} and created_at between ${start} and ${end}) as vault_items,
      (select count(*)::int from relationship_moments m join people p on p.id=m.person_id where m.user_id=${userId} and p.user_id=${userId} and m.date between ${from} and ${to}) as moments,
      (select count(*)::int from journal_entries where user_id=${userId} and date between ${from} and ${to}) as journal_entries`),
    getIntentionStreak(userId, getTodayDate(req), from, to),
    db.execute(sql`select count(*)::int as total from (
      select date from intentions where user_id=${userId} and date between ${from} and ${to}
      union select date from gratitude_entries where user_id=${userId} and date between ${from} and ${to}
      union select c.date from habit_checkins c join habits h on h.id=c.habit_id where h.user_id=${userId} and c.date between ${from} and ${to}
    ) days`),
    db.execute(sql`select mood,count(*)::int as total from journal_entries where user_id=${userId} and date between ${from} and ${to} group by mood`),
    db.execute(sql`with words as materialized (
      select lower(token) as token from journal_entries j cross join lateral regexp_split_to_table(j.content, '[^[:alnum:]_]+') token
      where j.user_id=${userId} and j.date between ${from} and ${to} and token <> ''
    ) select (select count(*)::int from words) as word_count,
      (select token from words where length(token)>3 and token not in (${sql.join(STOP_WORDS.map(w => sql`${w}`), sql`,`)})
        group by token order by count(*) desc,token asc limit 1) as top_word`),
    db.execute(sql`select p.id as person_id,p.name,count(*)::int as moment_count
      from relationship_moments m join people p on p.id=m.person_id
      where m.user_id=${userId} and p.user_id=${userId} and m.date between ${from} and ${to}
      group by p.id,p.name order by count(*) desc,p.id limit 5`),
  ]);
  const c = countsResult.rows[0], words = wordsResult.rows[0];
  return res.json({
    year,
    numbers: { daysActive: datesResult.rows[0].total, intentionsCompleted: c.intentions_completed,
      longestStreak: streak.longestStreak, gratitudeEntries: c.gratitude_entries, habitCheckins: c.habit_checkins, goalsCompleted: c.goals_completed },
    story: { lifeEventsAdded: c.life_events, lettersWritten: c.letters, futureMessagesSet: c.messages, vaultItemsAdded: c.vault_items },
    people: { totalMoments: c.moments, topPeople: peopleResult.rows.map(p => ({ personId: p.person_id, name: p.name, momentCount: p.moment_count })) },
    growth: { journalEntries: c.journal_entries, moodBreakdown: Object.fromEntries(moodsResult.rows.map(r => [r.mood, r.total])), wordCount: words.word_count },
    topWord: words.top_word ?? null,
  });
});
export default router;
