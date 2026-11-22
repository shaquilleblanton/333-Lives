# Part A and Part B completion report

Prepared November 22, 2026.

## Scope and status

**A1–A8 and B1–B12 are implemented and verified in development.**

- No production database access, production cleanup, publish, commit or push was performed.
- The checked-out base commit is `9bc7de44370295889bd0deff964e935bf389ed06`; this work is an uncommitted reviewable change set.
- Installed-client compatibility is preserved: forbidden fields are silently removed; unchanged stored values are omitted before new validation or media association.
- No mobile/web screens, app features, Clerk tenant settings, Sentry settings, build numbers or credentials were edited. Generated API clients were refreshed.
- **Do not publish the current final constraint set directly over uncleaned production data. Follow the two-stage rollout below.**

## Verification

| Check | Result |
|---|---|
| `pnpm run typecheck` | Passed: shared libraries, API, mobile, web, sandbox and scripts |
| `pnpm --filter @workspace/api-server run test` | 238 tests passed across 16 files |
| `pnpm --filter @workspace/mobile run test --runInBand --testTimeout=15000` | 165 tests passed across 19 suites |
| `pnpm --filter @workspace/web run test` | 31 tests passed across 2 files |
| Total configured tests | **434 passed across 37 suites/files** |
| API production-style bundle/start through its managed development workflow | Passed |
| Proxied `/api/healthz` | HTTP 200, `application/json; charset=utf-8`, `{"status":"ok"}` |
| Final development schema push | `No changes detected` |
| Final development cleanup dry run | Zero archive/remove/update operations in all three source tables |

Initial test failures were corrected expectations for owner-scoped file removal and unchanged-avatar handling, plus a reminder fixture that attempted to put an impossible date into a PostgreSQL date column. The corrected fixture tests corrupt JSON reminders instead. No database validation was weakened.

The web and Expo preview workflows were not started; their suites and typechecks were run. The health screenshot's unrelated root-favicon request returned 502 because the web workflow is stopped; the API health request itself returned 200. No native EAS build, installed-device session, browser sign-in journey or real external AI request was run.

## Part A results

| Item | Result |
|---|---|
| A1 | Life Timeline accepts real `YYYY`, `YYYY-MM` and `YYYY-MM-DD`, including real leap dates; impossible months/days and year zero are rejected. |
| A2 | New timeline documents allow PDF, Word/DOCX, plain text, supported photos, TIFF and BMP scans. Stored attachment entries pass through unchanged. Only new entries are validated and associated. Documents use attachment download headers. |
| A3 | Route-specific limits respect existing exceptions such as family notes 5,000, family moment titles 300, feedback details/admin notes 5,000 and story answers 10,000. Identical stored edit values bypass new caps without being rewritten. Nested album items and workout blocks use owner-checked prior records too. |
| A4 | Identical stored avatars, person/family photos and collection covers are omitted before association. Legacy external URLs can be re-saved without new metadata writes. |
| A5 | Express app and all routers are explicitly case-sensitive, matching policy/guard paths. |
| A6 | Auth precedes JSON/form parsing. Normal limit is 100 KB; journal, letters, story answers and vault JSON/form routes have explicit 1 MB legacy-long-text allowances. Vault upload retains its authenticated route-level raw limit. Signed-out API requests are limited by the actual socket IP; Clerk proxy requests are excluded. |
| A7 | Messages, letters, story answers, life events, voice memos and What's Good single-item media removals pass the caller ID to the ownership-aware storage helper; direct file deletes were removed from those paths. |
| A8 | Community time fields reject impossible date-times; admin cache-purge errors are generic; no-op memo edits return the normal public memo shape. |

## Part B results

| Item | Result |
|---|---|
| B1 | Unique user/date/slot and order 0–2 constraints; deterministic archive-first cleanup; idempotent concurrent slot creation; occupied-slot edits/fourth slots refused; past-day edit/toggle/delete returns 409. Application advisory locks also protect the temporary expand stage. |
| B2 | Dashboard, history, celebration and annual review use one shared exact-three-valid-slots streak rule. Tests cover gaps, unfinished today, missing/deleted and duplicate rows, year boundaries, November 1, 2026, March 8, 2027 and the actual U.S. spring DST transition on March 14, 2027. |
| B3 | Unique habit/date; archive-first dedupe; idempotent check-in; mood retained; authenticated `DELETE /habits/:id/checkin` undoes only local today. Check-in/undo share an advisory lock. Read-time current/longest streaks are used in habits, dashboard, no-op edit responses and coach context. |
| B4 | One gratitude row per user/day; duplicate values merged into the newest row after archiving every affected original. Journal remains multi-entry; today selects latest creation time, breaking ties by ID. |
| B5 | Per-user/date, parent and posting-user/created-time indexes were added. A database-backed test verifies every public table with a `user_id` has a leading user index; relevant unique constraints supply composite indexes. |
| B6 | Dashboard uses SQL vault/message counts and metadata-only upcoming messages; it reads completed-day aggregates, not historical intention content. Habits fetch check-ins in one grouped query rather than one query per habit. Measured query counts below. |
| B7 | Independent per-user RSVP rows and counts; repeated responses upsert only the caller. Locked/Busy events refuse responses. Non-owner legacy `status` reflects the caller's own response. |
| B8 | Bilateral server-side What's Good blocks hide posts, media access and reactions in both directions. Block/list/unblock and post-report endpoints are available. Owner-only feedback moderation can retrieve proper reports; legacy feedback reports still work. |
| B9 | Review uses the shared streak rule, journal date, local-year timestamp boundaries and SQL word counting. Goal completion timestamps are set on reaching 100 and cleared on dropping below 100. |
| B10 | Message availability uses the recipient account's request timezone/local day rather than a stored clock time. Existing passcode and sealed-content restrictions remain. |
| B11 | February 29 reminders use February 28 in non-leap years; impossible custom reminder dates fail writes; corrupt legacy reminder entries are skipped without failing the response. |
| B12 | Schema-defined archive, default read-only dry run, atomic apply, development verification, staged production instructions and rollback considerations are included here. No production action was taken. |

## Query counts: before and after

Measured with real HTTP requests against the development database, warm authentication, no response caching, and SQL calls counted at `pool.query`. Both measurements include the per-request account-deletion/tombstone check.

| Owned habits | Dashboard before | Dashboard after | Today core before | Today core after |
|---|---:|---:|---:|---:|
| 1 | 9 | **8** | 21 | **20** |
| 12 | 9 | **8** | 32 | **20** |

Today core is the six-request fan-out: `/dashboard`, `/intentions`, `/intentions/history`, `/people/reminders`, `/events`, `/habits`. The larger after-fixture also includes 60 historical days of intention slots and habit check-ins. An assertion requires equal counts for one and twelve habits.

These are SQL-query budgets, not render timing or a claim that all returned history has constant size. They exclude conditional daily AI generation, celebration writes, retry/refetch traffic and client-cache-dependent requests. Dashboard streak computation reads grouped completed dates; it does not load all historical intention rows/text. Habit history is grouped into one read, but returned history still grows with actual check-in data.

## Development database actions actually taken

1. Applied the additive/expand schema with:
   `DB_INTEGRITY_STAGE=expand pnpm --filter @workspace/db run push`.
2. Ran the default read-only cleanup dry run.
3. Ran the explicitly acknowledged development cleanup:
   `pnpm --filter @workspace/scripts exec tsx ../lib/db/src/cleanup-cli.ts --apply --acknowledge-data-changes`.
4. Cleanup archived **one original intention** and moved it into a free valid slot. No rows were removed or merged. Check-ins and gratitude needed no cleanup.
5. The normal final schema push stopped at Drizzle's interactive offer to truncate existing check-ins before adding uniqueness. **That offer was not accepted; no truncation or forced push ran.**
6. Checked development for duplicates and invalid slots: all zero. Then added only the four intended constraints to development in one transaction:

   ```sql
   BEGIN;
   ALTER TABLE intentions ADD CONSTRAINT intentions_user_date_order_unique UNIQUE (user_id,date,"order");
   ALTER TABLE intentions ADD CONSTRAINT intentions_order_check CHECK ("order" BETWEEN 0 AND 2);
   ALTER TABLE habit_checkins ADD CONSTRAINT habit_checkins_habit_date_unique UNIQUE (habit_id,date);
   ALTER TABLE gratitude_entries ADD CONSTRAINT gratitude_user_date_unique UNIQUE (user_id,date);
   COMMIT;
   ```

7. Final normal schema push: **No changes detected**. Final cleanup dry run: **all zero**.

Integration tests also created and removed their own synthetic users/rows. Cleanup transaction tests used connection-local temporary fixture tables, not copies of live application tables.

## Production rollout: two stages, no automatic data cleanup

### What Replit does, and does not do

For this project's managed PostgreSQL, Publish compares the **physical development schema** with production, asks for approval of ambiguous renames, and applies the approved schema diff. It does not replay development cleanup DML or copy the development archive/data into production. Task post-merge setup can synchronize development only. No startup/build/publish migration hook was added.

Reference: https://docs.replit.com/cloud-services/storage-and-databases/production-databases

Do not select an overwrite-production-data option. Do not redirect the workspace database push at production. Do not run schema DDL manually against production or accept any truncate/drop-data proposal.

### Preparation and stage 1: expand only

1. Review this change set and choose a maintenance window. Confirm production recovery/PITR coverage before data repair; the row journal is not a full database backup.
2. Preserve the tested final schema source. Before the first Publish, put the **development physical schema** into expand mode:

   ```sh
   DB_INTEGRITY_STAGE=expand pnpm --filter @workspace/db run push
   ```

   This temporarily removes only the three new uniqueness constraints and the new intention-order check from development; it keeps all tables, rows, columns and indexes otherwise. Review the diff and stop for any unrelated rename, drop, truncation or data-loss proposal.

   **The development database currently has the final constraints enabled. Setting a deployment environment variable alone does not change Publish's schema diff. The dev-side push above is essential.**

3. Review stage 1's Publish diff. It should create `cleanup_archive`, `community_rsvps`, `pulse_blocks`, `pulse_reports`, add nullable `goals.completed_at`, and add the requested indexes. It must not impose the three dedupe-dependent unique constraints or slot check yet.
4. The user publishes this additive schema and compatible API. Verify the health endpoint, installed-client reads/edits, table/column presence and no unexpected 5xx errors. The archive table is schema-defined so future synchronization recognizes it.

### Production cleanup: explicit manual data repair

5. Temporarily quiesce writes while cleanup and final constraint deployment are completed. Application advisory locks protect new slot/check-in writers, but older application processes must not write duplicates between cleanup and enforcement.
6. An authorized operator runs the **same DML-only cleanup** in a controlled environment already configured for the intended production database. It is never a build/startup hook, and the Replit Agent's production SQL connection remains read-only. Confirm the target outside the script before doing anything.
7. First run without `--apply` (or with `--dry-run`). It opens a read-only transaction, reports per-table archive/remove/update counts, and rolls back. Review the counts; no raw private rows are printed.
8. With approved counts and recovery coverage, run with both `--apply --acknowledge-data-changes`. It takes transaction-scoped write-blocking table locks, writes **all original rows to the archive before any source mutation**, then deletes/merges/moves and commits atomically. Any failure rolls the whole operation back.
9. Record the returned cleanup run ID securely in the operational change record. Rerun dry-run: every count must be zero. Verify max three valid slots/day; no duplicate user/date/slot, habit/date or gratitude user/date groups; and inspect archive counts by run ID.

Production data repair is a separate operator-approved action, not something Publish performs or something run in this change.

### Stage 2: enforce and verify

10. Restore development's final schema by running the normal development push without `DB_INTEGRITY_STAGE=expand`. If Drizzle asks about truncation, decline; use a reviewed non-destructive dev-side constraint application as demonstrated above, never a force/truncate workaround. Verify a normal dev push reports no changes.
11. The user reviews and publishes the schema diff adding exactly the three unique constraints and the intention order check. Allow time for index/constraint construction; this is not a zero-downtime promise.
12. Verify constraint presence, clean dedupe counts, retries returning the existing slot/check-in, 409 on past intention writes, mood/undo behavior, local-midnight unlocking, independent RSVPs, bilateral blocks/reports, and legacy full-row edits. Then resume writes and watch Sentry/API 4xx/5xx and request latency.

If Publish fails, stop and inspect its exact migration error/diff. Do not accept destructive changes, change database ownership, add startup DDL or try to bypass the managed schema workflow.

### Rollback

- An apply failure before commit automatically restores both source data and archive state; this is covered by an integration test.
- Keep writes stopped for any immediate post-cleanup rollback. First prefer the last working **expanded-schema-compatible** application release; additive columns/tables need not be deleted.
- Restoring archived duplicates requires removing only the new final constraints through the supported **development schema → reviewed Publish** flow first. Do not restore duplicates into enforced unique constraints.
- Using the recorded run ID and a reviewed data-only transaction, restore each archived original to its original source table/ID; replace a changed survivor's fields from its pre-merge/move original, and reinsert removed rows. Keep the archive itself. Restore parent habits/users first if they were independently changed. Check owned relations and sequence positions before resuming writes.
- Never blindly replay archive rows after normal traffic resumes: subsequent user edits/deletions must be reconciled first. Account and habit erasure deliberately remove relevant archived private data, so such rows are no longer available for restoration.
- For a wider recovery, use the production database's recovery/PITR procedure and reconcile later writes. A code rollback or a development checkpoint is not a substitute for production data recovery.

## Decisions and limitations

- One schema-defined `cleanup_archive` has id, source table, original JSON row, reason, removal timestamp and cleanup run ID. It is a repair audit journal, not a general backup service. No public archive endpoint exists.
- Every removed **or changed/merged** original is archived, including a moved out-of-range intention and the surviving gratitude row before merging. All copies precede mutations in one transaction.
- Intention keeper: completed first, then earliest creation/ID. Invalid slots fill remaining slots deterministically; surplus rows are archived and removed.
- Duplicate check-ins retain the earliest original, including its mood/note; alternatives remain in the archive. Gratitude retains the latest row and joins distinct text per field with blank lines.
- No CSV export was produced: it was optional, and avoiding an extra private-data file is safer. Dry run prints only counts and a run identifier.
- Existing completed goals with no reliable completion instant are **not assigned invented historical timestamps**. They are excluded from completion-year totals until a real completion transition is recorded; unrelated edits do not fabricate a timestamp.
- Existing community global statuses cannot identify who responded. No fictitious RSVP rows were backfilled. New responses are per-user. Native/web `pending` remains supported and counts as “maybe”; new `maybe` is returned as legacy `pending` in a non-owner's compatibility status. “Busy” is the existing UI label for a locked event.
- For legacy future-message timestamps, their UTC calendar-date portion remains the intended selected date; availability now compares it with the user's request-local day. Missing/invalid timezone keeps the existing UTC fallback.
- Signed-out requests use a conservative 60/minute socket-IP limit, not untrusted forwarded headers. A shared reverse-proxy socket can group signed-out callers; verified signed-in callers use the existing per-user budget. Rate limits remain process-local, not a distributed multi-instance counter.
- Long legacy text is re-saveable within explicit 1 MB route body limits, not an unlimited buffering exemption. New changed text remains subject to route caps.
- Archive entries are removed on account erasure; habit deletion also removes its archived check-ins before the ownership mapping disappears. This prevents the new journal from defeating existing account deletion.
- No production dry run was performed, so production duplicate counts, duration, lock impact and historical data quality remain unknown. No EAS/TestFlight rebuild or real-device smoke test was attempted.

## Every changed file, one line each

### API tests

- `artifacts/api-server/src/__tests__/account-deletion.integration.test.ts` — verifies account erasure also removes private cleanup originals.
- `artifacts/api-server/src/__tests__/authorization-media.integration.test.ts` — updates media-removal assertions to require the caller's ownership ID.
- `artifacts/api-server/src/__tests__/security-hardening.integration.test.ts` — adds compatibility, parser, media, integrity, RSVP, blocking, reporting and query-budget integration coverage.
- `artifacts/api-server/src/__tests__/integrity-cleanup.integration.test.ts` — tests read-only dry run, archive-first apply, repeat safety, failure rollback and leading user indexes.
- `artifacts/api-server/src/__tests__/phase2-rules.test.ts` — tests approximate dates, route limits, document types, exact-three streaks, timezones, reminders and cleanup choices.

### API app, middleware and helpers

- `artifacts/api-server/src/app.ts` — makes routing case-sensitive and moves scoped parsers/rate limiting behind the correct authentication boundary.
- `artifacts/api-server/src/lib/date.ts` — adds local-year bounds and local-day future-message availability.
- `artifacts/api-server/src/lib/mediaTypes.ts` — adds safe timeline document MIME types while retaining attachment serving for non-inline media.
- `artifacts/api-server/src/lib/annual-reminders.ts` — adds defensive recurring-date calculation and leap-day fallback.
- `artifacts/api-server/src/lib/community-responses.ts` — groups RSVP counts and decorates events with caller-specific compatibility responses.
- `artifacts/api-server/src/lib/editableRecord.ts` — retrieves owned prior rows, including nested resources, for legacy full-row edits.
- `artifacts/api-server/src/lib/habit-responses.ts` — fetches grouped check-ins and derives all habit response streaks.
- `artifacts/api-server/src/lib/intention-streaks.ts` — centralizes exact-three-slot streak calculation and completed-day SQL aggregation.
- `artifacts/api-server/src/lib/pulse-blocks.ts` — resolves both directions of the user's blocking relationships.
- `artifacts/api-server/src/middlewares/auth.ts` — avoids repeated provisioning/tombstone work when app-level auth already succeeded.
- `artifacts/api-server/src/middlewares/inputPolicy.ts` — adds route caps, unchanged-value omission, timeline date support, event timestamp checks and new endpoint allow-lists.
- `artifacts/api-server/src/middlewares/security.ts` — adds a signed-out socket-IP request limit without trusting forwarded addresses.
- `artifacts/api-server/src/middlewares/writeGuards.ts` — protects past intentions, validates only new timeline media and returns compatible no-op responses.

### API routes

- `artifacts/api-server/src/routes/admin.ts` — uses case-sensitive routing and generic purge failures while logging the real error.
- `artifacts/api-server/src/routes/affirmations.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/anthropic.ts` — aligns routing and supplies AI coach context with grouped, computed owned habit streaks.
- `artifacts/api-server/src/routes/community.ts` — adds independent RSVP writes/counts and rejects responses to locked events.
- `artifacts/api-server/src/routes/dashboard.ts` — replaces full-row/count and N+1 reads with fixed-count grouped/aggregate queries.
- `artifacts/api-server/src/routes/events.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/family-members.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/feedback.ts` — adds owner-only moderation report retrieval without removing legacy feedback.
- `artifacts/api-server/src/routes/goals.ts` — records real completion transitions and preserves unknown historical completion dates.
- `artifacts/api-server/src/routes/gratitude.ts` — upserts a single daily entry and returns a friendly conflict for occupied-day edits.
- `artifacts/api-server/src/routes/habits.ts` — groups history, makes check-ins idempotent, adds undo and safely erases owned habit archive rows.
- `artifacts/api-server/src/routes/health.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/index.ts` — aligns the mounted route collection's case sensitivity.
- `artifacts/api-server/src/routes/intentions.ts` — enforces slot semantics, serializes retries/slot edits, protects past days and shares streak calculations.
- `artifacts/api-server/src/routes/journal.ts` — deterministically selects the newest same-day entry.
- `artifacts/api-server/src/routes/legacy-letters.ts` — makes media removals owner-scoped and aligns routing.
- `artifacts/api-server/src/routes/life-events.ts` — preserves old attachments, avoids double association/default erasure and scopes cleanup to the caller.
- `artifacts/api-server/src/routes/memory-collections.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/messages.ts` — uses local-day unlock checks and owner-scoped audio removal.
- `artifacts/api-server/src/routes/people.ts` — handles leap birthdays and skips malformed reminder rows.
- `artifacts/api-server/src/routes/pulse.ts` — enforces bilateral visibility/reaction filtering, adds block/report endpoints and scopes media deletion.
- `artifacts/api-server/src/routes/relationship-moments.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/review.ts` — computes correct user-local annual totals, shared streaks, completion-year goals and SQL journal word metrics.
- `artifacts/api-server/src/routes/storage.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/story-answers.ts` — preserves omitted unchanged answer fields and scopes replaced/deleted audio cleanup.
- `artifacts/api-server/src/routes/tasks.ts` — aligns router case sensitivity with security policies.
- `artifacts/api-server/src/routes/users.ts` — removes owned cleanup originals atomically with account deletion and aligns routing.
- `artifacts/api-server/src/routes/vault.ts` — aligns router case sensitivity; existing authenticated raw upload behavior remains.
- `artifacts/api-server/src/routes/voice-memos.ts` — replaces direct storage deletion with the ownership-aware helper and aligns routing.
- `artifacts/api-server/src/routes/workouts.ts` — aligns router case sensitivity with security policies.

### API contract and generated clients

- `lib/api-spec/openapi.yaml` — documents check-in undo, block/report APIs, RSVP fields and goal completion timestamps.
- `lib/api-client-react/src/generated/api.schemas.ts` — regenerated shared request/response types.
- `lib/api-client-react/src/generated/api.ts` — regenerated client functions and query/mutation hooks.
- `lib/api-zod/src/generated/api.ts` — regenerated API validators.

### Database maintenance and schema

- `lib/db/src/index.ts` — exports the pure cleanup planner and explicit maintenance runner.
- `lib/db/src/cleanup-cli.ts` — provides default read-only dry run and explicitly acknowledged DML apply; never called at startup/publish.
- `lib/db/src/integrity-cleanup.ts` — plans deterministic repairs and archives every affected original before atomic changes.
- `lib/db/src/schema/integrity-stage.ts` — lets development schema tooling stage expand separately from final enforcement.
- `lib/db/src/schema/integrity.ts` — defines the shared cleanup archive, independent RSVPs, bilateral blocks and moderation reports.
- `lib/db/src/schema/index.ts` — exports the new schema-defined tables.
- `lib/db/src/schema/affirmations.ts` — adds the user/date index.
- `lib/db/src/schema/ai-conversations.ts` — adds the owning-user index.
- `lib/db/src/schema/ai-messages.ts` — adds the conversation-parent index.
- `lib/db/src/schema/community.ts` — adds the owning-user index.
- `lib/db/src/schema/events.ts` — adds the user/start-time index.
- `lib/db/src/schema/family-members.ts` — indexes family members and moments by owning user and parent.
- `lib/db/src/schema/feedback.ts` — adds the owning-user index.
- `lib/db/src/schema/goals.ts` — adds nullable completion timestamps, bounded progress and the owning-user index.
- `lib/db/src/schema/gratitude.ts` — adds staged daily uniqueness, which also supplies the user/date index.
- `lib/db/src/schema/habits.ts` — adds the user index and staged unique habit/date check-ins.
- `lib/db/src/schema/intentions.ts` — adds staged unique daily slots and the order-range check.
- `lib/db/src/schema/journal.ts` — adds the user/date index.
- `lib/db/src/schema/legacy-letters.ts` — adds the owning-user index.
- `lib/db/src/schema/life-events.ts` — adds the owning-user index and explicit optional edit attachment schema.
- `lib/db/src/schema/memory-collections.ts` — adds collection-owner and item-parent indexes.
- `lib/db/src/schema/messages.ts` — adds the owning-user index.
- `lib/db/src/schema/people.ts` — adds the owning-user index.
- `lib/db/src/schema/pulse.ts` — adds posting-user/created-time and reaction-owner indexes.
- `lib/db/src/schema/relationship-moments.ts` — adds owning-user and person-parent indexes.
- `lib/db/src/schema/tasks.ts` — adds the owning-user index.
- `lib/db/src/schema/vault.ts` — indexes vault/contact ownership and both sides of family links.
- `lib/db/src/schema/voice-memos.ts` — adds the owning-user index.
- `lib/db/src/schema/workouts.ts` — adds session user/date and workout-block parent indexes.

### Report and durable project guidance

- `docs/phase2-security-integrity-report.md` — records the complete delivery, verification, decisions and staged rollout/rollback instructions.
- `.agents/memory/api-compatibility.md` — records the user-confirmed timeline partial-date and document compatibility contract.
- `.agents/memory/dev-schema-push-prompts.md` — records that populated-table uniqueness prompts must never be answered with truncation.
- `.agents/memory/cleanup-journal.md` — records the user's single schema-defined archive requirement and its purpose.
- `.agents/memory/MEMORY.md` — indexes the durable cleanup-journal decision for future work.
