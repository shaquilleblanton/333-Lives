# Phase 3A report — Part C and Part D

## Scope and status

Implemented C1–C9 and D1–D6 against the existing application. No production database was read or changed, nothing was published, and no EAS or native build was run. There was no Git commit or push.

Changes were checked against the existing web and installed-mobile API contracts. Old fields and endpoints remain available; restricted write fields continue to be silently stripped. Intentional consent and quota responses are new, as requested.

The development schema was pushed additively for the new tables and columns. Both maintenance commands were run in **dry-run mode only** against development, host `helium`, database `heliumdb`. Existing user Vault content was not migrated.

## Part C

| Item | Result |
| --- | --- |
| C1 | Both maintenance CLIs print host/database without credentials, default to dry-run, accept explicit `--dry-run`, and refuse apply without matching `--expect-host` plus `--acknowledge-data-changes`. Apply transactions set a five-second lock timeout. |
| C2 | Gratitude planning reports the longest **uncapped merged value** per field. Stored merged items are capped at 2,000 characters, reflection at 20,000; complete originals are archived first. |
| C3 | A distinct displaced intention moves into a free slot on that day. Identical duplicates, or overflow with no free slot, are archived and removed. Moved rows are archived before mutation too. |
| C4 | Express trusts exactly one proxy hop. The signed-out limiter uses Express `req.ip`, allows 300/minute, and skips the health check and public object assets. One hop represents Replit's edge immediately before this service; arbitrary client-supplied forwarding chains are not trusted wholesale. |
| C5 | Gratitude updates strip `date`, leaving the stored day unchanged even for full-row clients. |
| C6 | Public object HEAD follows the public GET authentication exemption. |
| C7 | Automated audit found **zero uppercase literal path segments** in the OpenAPI paths or generated client URL templates. Camel-case parameter names are not route literals. |
| C8 | Installed Community UI treats `pending` as selected Maybe. A non-owner with no response now receives legacy status `open`, which selects no RSVP option. Real Maybe still maps to `pending`. |
| C9 | Future-message writes accept real plain calendar dates, stored at UTC midnight as an unambiguous calendar representation. Unlock checks apply the user's local calendar day, including UTC+14. Legacy timestamp input remains accepted; existing timestamps were not rewritten. |

Proxy reference: https://docs.replit.com/help/networking-and-app-errors

### Development dry-run results

`pnpm --filter @workspace/api-server run integrity:cleanup --dry-run`

- Intentions: archive 0, remove 0, update 0.
- Habit check-ins: archive 0, remove 0, update 0.
- Gratitude: archive 0, remove 0, update 0.
- Longest planned gratitude merges: 0 for every field, because no merge was needed.
- No rows written.

`pnpm --filter @workspace/api-server run vault:migrate --dry-run`

- Plaintext Vault text rows: **5**.
- Old-key files requiring migration: **0**.
- Changed rows: **0**.
- No rows or objects written.

## Part D

### D1 — Circles

- Any signed-in user can create named circles; Family is created idempotently.
- Invitations use 32 random bytes, store only a SHA-256 token hash, expire after seven days, are revocable and single-use, and are accepted inside a locking transaction.
- Acceptance attempts are persisted and limited to ten per fifteen minutes per user. Both successful and failed attempts count.
- Acceptance creates reciprocal circle memberships and server-controlled People linkage. Family acceptance also creates the accepted Vault family relationship.
- Membership removal and leaving remove the reciprocal relationship. Feed and Community visibility re-check current links and blocks. Removing Family access revokes Vault family links.
- Existing owner-admin linking and Vault invitation endpoints remain.
- Web and mobile support creation, sharing, paste acceptance, membership lists and removal. Web preserves the pending token across sign-in; mobile preserves it across sign-in/sign-up and handles the existing `lives333://invite/<token>` scheme.
- **Decision:** circles are private, bilateral contact groups, not automatically connected cliques. Another named connection can still authorize feed access after one group is removed; Family removal revokes Vault access regardless.

### D2 — Media

- New access URLs contain a one-hour, resource-specific, viewer-specific HMAC capability. Signing uses a domain-separated existing server session secret; no additional media secret is required.
- Both issuance and every playback re-check ownership, membership, blocks and Vault family permissions. Removing access invalidates an already-issued URL at the next request.
- The serving endpoint streams with correct content type, `nosniff`, private/no-store caching and attachment disposition for documents or unknown non-media types.
- Single byte-range and suffix requests support native media players without whole-file buffering.
- Vault ciphertext is authenticated in a bounded-memory first pass, then decrypted and streamed in a second pass. The storage generation is pinned. This deliberately costs an extra file read rather than releasing unauthenticated plaintext.
- Existing media fields remain. New fields cover memos, collection covers/items, family and People photos, story recordings, Life Timeline attachments, Pulse media/author avatars, profile avatars and Vault files.
- Add from Vault stores a Vault item reference rather than copying a private storage path. Current Vault access is checked when rendering it.
- Clients refresh URLs on failures and foreground/visibility changes; audio refreshes before playback. Failed signed access never falls back to an unauthenticated raw object path.
- Account changes clear capability caches and query caches. Epoch checks stop pending requests from repopulating a prior user's cache.
- **Decision:** the capabilities are bearer URLs. Do not share them. They expire within an hour and access is re-checked; a URL already handed to a rendered element is not remotely erased from that element.
- Error logs and Sentry error request context omit query strings so media capabilities are not retained there.

### D3 — AI

- Consent timestamp and enabled state are server-stored. New users start disabled; calls require both consent and enablement.
- Mobile has the first-use consent card and Profile switch. Web has the same exact consent disclosure and switch in Profile; it does not invent new AI-generation screens where none existed.
- Disclosure: “Coach uses Claude by Anthropic. It sees your name, streak, habits and goals, never your Vault, letters or recordings.”
- Every generation uses the shared safety instructions: warm and brief, not a human or professional adviser, no invented personal facts, gentle about grief, and caring crisis guidance including US call/text 988.
- Coach uses `claude-haiku-4-5`, 400 maximum tokens, three generated insights/day, with cached reads and explicit refresh consumption.
- Affirmations use Haiku, 150 tokens, one/day, server-cached and saved once to affirmations.
- Chat remains `claude-sonnet-4-6`, 1,024 tokens, latest twenty messages and 4,000 characters per submitted message, thirty messages/day.
- Quotas are persisted by the user's local calendar day, reserved transactionally before provider calls, and survive restarts.
- **Decision:** a provider attempt consumes its reservation even if the provider fails. This prevents retries/concurrency from bypassing cost caps. Friendly failure/limit responses and the mobile static daily-affirmation fallback remain.
- Provider errors reach Sentry without returning internal errors to clients.
- Prompts use only the disclosed profile/habit/goal/derived-streak context. Private intentions text, journals, Vault, letters and recordings are not added.
- Generated affirmations are not saved again by either client. The Coach Today pill now retains the complete label.

### D4 — Vault encryption

- New file encryption and text use version 2, AES-256-GCM and the new dedicated key.
- Version 1 files remain readable using the original SESSION_SECRET-derived key. Legacy plaintext text remains readable until the guarded migration runs.
- Missing/malformed dedicated key returns clear `VAULT_NOT_CONFIGURED` 503 responses for Vault writes; unrelated app features continue working.
- Family listing never returns decrypted content.
- The DML-only migration defaults to dry-run, has the same host/acknowledgment guard and lock timeout, compares locked rows against the read snapshot, and is idempotent.
- Every changed original is placed in schema-defined `cleanup_archive` before mutation. The original row JSON is **itself encrypted** inside the archive, rather than introducing a second plaintext copy.
- Old files stay at their original paths for recovery; replacement ciphertext is written to a new immutable object path. Account deletion includes owned archived file references.
- **Decision:** leave a harmless orphan on an ambiguous storage/commit failure rather than risk deleting a committed file. Rerun or inspect the failed run before cleanup.
- Migration may load one old file at a time during re-encryption; normal serving is bounded-memory streaming.

### D5 — Upload limits

- Declared type, feature and size are checked before issuing an upload URL.
- Images and documents: 25 MB; audio: 50 MB; video: 200 MB only for supported features.
- Signed upload declarations are persisted. Attachment re-checks the actual object's MIME type, byte size, ownership and feature; owned oversize objects are deleted and rejected. Foreign objects are never deleted.
- Vault raw upload parsing now chooses the per-type limit **before reading the body**; legacy office, RTF and JSON document formats remain supported as downloads.
- **Constraint:** the current managed signed-PUT interface accepts path/method/expiry, not a byte-range condition. It cannot bind an upload's byte maximum into the PUT signature. Final enforcement happens at attachment; this is not claimed as an upstream hard cap on an unattached raw PUT.
- Legacy clients may omit feature. Existing requests still work; final attachment policy supplies the feature restrictions.

### D6 — Account deletion

- Cleanup runs only after the server confirms successful deletion.
- It clears all AsyncStorage, query and media-capability caches, app SecureStore keys, and every entry inside Expo's app cache and document directories, keeping the root directories.
- Clerk sign-out clears its own session token cache.
- Partial filesystem cleanup is reported honestly instead of claiming every local file was removed. A server deletion failure leaves local data alone.

## Verification

- Full workspace typecheck: passed.
- API full suite: **18 files, 278 tests passed**, including query-redaction regression checks.
- Mobile full suite: **21 suites, 182 tests passed**.
- Web full suite: **4 files, 45 tests passed**.
- Total: **505 automated tests passed**; the final full workspace typecheck also passed.
- Frozen dependency install: passed with pnpm 10.26.1.
- API and web managed workflows start and serve requests; no EAS/native build.
- Public invite page checked at 390×844.
- One signed-in browser journey passed: fresh accounts, Family invite creation, signed-out landing, sign-in handoff, explicit acceptance, mutual membership, safe 410 on reuse, confirmation before removal, and removal reflected for both accounts.
- Unit/integration coverage includes every C item, permissions for each signed-media resource, blocked/non-member denial, invitation revocation/expiry/throttling, Vault references, AI consent/cache/quota/concurrency/context limits, encryption/version compatibility, guarded migration, upload caps and account cleanup.
- Existing fixed-query-count assertions for the dashboard/Today remain passing. This phase did not re-benchmark a native device.

### Remaining verification limits and observations

- No physical-device or new TestFlight run; no EAS/native build was permitted.
- Actual provider calls were mocked in automated tests, avoiding AI spend.
- Real native audio seeking and hour-long expiry were not exercised on-device; byte ranges, refresh logic and permissions have automated coverage.
- Two isolated development Clerk browser-test accounts remain. Their circle connection was removed. No existing user account was deleted.
- Circle member lists update after refresh/reload, not through a new realtime subscription.
- A used invitation is safely rejected on Accept; the landing page does not expose a pre-auth token-validity oracle.
- Mobile tests emit non-failing React testing warnings.
- Production secrets/schema/data were not inspected; production rollout must not assume the existing Phase 2 constraints are already applied.

## Required secrets and delivery

**New secret name: `VAULT_ENCRYPTION_KEY`.**

Generate a unique persistent 32-byte base64 value for each environment in a private local terminal:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Add it securely to development and production configuration before enabling new Vault writes there. Do not paste it into chat or commit it. **Shad must back it up securely: losing it makes version-2 Vault text, files and encrypted archive originals unreadable.** Retain and back up the existing `SESSION_SECRET` while any version-1 files remain; changing it blindly breaks their decryption. No actual key values were displayed or saved in this report.

No new native dependencies, app identifiers or Expo native configuration were introduced. However, the current mobile configuration has neither an EAS Update URL nor runtime version. Deliver these mobile JS/screens/deep-link routes in a **new TestFlight/iOS and Android release**; the already-installed binary will not acquire them from a server publish. The server remains compatible with that older binary.

## Production rollout — preparation only

Nothing in this section has been run against production.

1. Review this report and the existing `docs/phase2-security-integrity-report.md` rollout. If Phase 2's unique constraints are not live, complete that report's expand/cleanup/contract process before promoting a constraint-bearing schema over duplicate production rows. Do not assume an additive Phase 3 schema cancels earlier pending constraint risks.
2. Securely set and back up the dedicated key in each environment; retain existing session keys. Take a managed database recovery point and a durable object backup appropriate to your retention policy.
3. Publish only when authorized. Replit's managed database promotion synchronizes the development **physical schema**, not development rows and not the cleanup/migration scripts' DML. The new circle/usage/upload tables, user AI fields and Vault-reference column are schema changes; actual repairs/re-encryption are manual.
4. In an explicitly authorized production maintenance context, run the two default/explicit dry-runs. Confirm the printed host **and database** are the intended target; workspace default `helium/heliumdb` is development, not production.
5. Review dry-run counts and execute guarded data changes only after approval:

```sh
pnpm --filter @workspace/api-server run integrity:cleanup --dry-run
pnpm --filter @workspace/api-server run vault:migrate --dry-run
# Only in the separately authorized target environment:
pnpm --filter @workspace/api-server run integrity:cleanup --apply --expect-host=<printed-host> --acknowledge-data-changes
pnpm --filter @workspace/api-server run vault:migrate --apply --expect-host=<printed-host> --acknowledge-data-changes
```

6. Verify row/archive counts, no duplicate integrity keys, own-Vault plaintext API presentation but encrypted stored text, version-1 and version-2 downloads, family redaction, consent gating, quota caching, and reciprocal invite/block/removal behavior. A second dry-run should report zero remaining migration work.
7. Release updated mobile clients separately. Keep legacy endpoint/field support until old installed versions are retired.
8. Prefer forward fixes or disable the affected feature if needed. New columns/tables are additive and can be retained during an app rollback. **Do not roll back to version-1-only Vault code while version-2 data exists.** Data recovery needs the archived encrypted originals, retained original objects and both appropriate keys; account for writes made after migration before restoring anything. There is intentionally no automatic destructive rollback script.

## Changed files

Paths below include new files and generated clients; one line per file. No generated build output is included.

### API and tests

- `artifacts/api-server/package.json` — adds guarded maintenance commands and the shared-catalog tsx CLI runtime.
- `artifacts/api-server/src/app.ts` — trusts one proxy hop, handles public HEAD, and mounts signed-media response decoration.
- `artifacts/api-server/src/lib/ai-policy.ts` — shared consent, safety instructions, persistent quota reservations and response caching.
- `artifacts/api-server/src/lib/circle-access.ts` — centralized bidirectional block, circle and Vault-family authorization.
- `artifacts/api-server/src/lib/community-responses.ts` — returns unselected legacy status for a missing RSVP.
- `artifacts/api-server/src/lib/editableRecord.ts` — compares decrypted owned Vault text during compatibility validation.
- `artifacts/api-server/src/lib/media-access.ts` — media capabilities, resource resolution and access checks.
- `artifacts/api-server/src/lib/media-range.ts` — validates native-player byte ranges and streams selected plaintext bytes.
- `artifacts/api-server/src/lib/objectStorage.ts` — verifies actual upload limits and ownership and returns generation-pinned Vault files.
- `artifacts/api-server/src/lib/upload-limits.ts` — declared/actual feature MIME and byte limits, including legacy Vault documents.
- `artifacts/api-server/src/lib/vaultCrypto.ts` — dedicated-key version-2 encryption, old-key reads and stream decryption.
- `artifacts/api-server/src/middlewares/errorHandler.ts` — omits capability-bearing query strings from error logs and Sentry request context.
- `artifacts/api-server/src/middlewares/inputPolicy.ts` — immutable gratitude dates, new route allow-lists and calendar-date compatibility.
- `artifacts/api-server/src/middlewares/media-responses.ts` — adds signed media fields while preserving legacy response fields.
- `artifacts/api-server/src/middlewares/security.ts` — corrected signed-out per-IP limiter and public exemptions.
- `artifacts/api-server/src/middlewares/writeGuards.ts` — handles reference-backed album items without raw-media reassociation.
- `artifacts/api-server/src/routes/anthropic.ts` — consent/settings, models, safety, context caps, quotas, caching and Sentry handling.
- `artifacts/api-server/src/routes/circles.ts` — self-service circles, guarded invitations and reciprocal membership lifecycle.
- `artifacts/api-server/src/routes/community.ts` — excludes blocked users from circle-visible events.
- `artifacts/api-server/src/routes/index.ts` — mounts new routes and returns clear Vault-key write-availability errors.
- `artifacts/api-server/src/routes/media.ts` — capability-authenticated streaming, Vault decryption and range/HEAD handling.
- `artifacts/api-server/src/routes/memory-collections.ts` — adds authorized Vault references and media content-type presentation.
- `artifacts/api-server/src/routes/pulse.ts` — adds authorized author avatar access URLs without extra author queries.
- `artifacts/api-server/src/routes/storage.ts` — validates upload declarations and persists attachment-limit manifests.
- `artifacts/api-server/src/routes/users.ts` — removes owned archived Vault files and invitation-throttle records on account erasure.
- `artifacts/api-server/src/routes/vault.ts` — version-2 writes, per-type raw limits and block-aware family access/redaction.
- `artifacts/api-server/src/scripts/migrate-vault.ts` — guarded, idempotent, dry-run-first encrypted Vault migration.
- `artifacts/api-server/src/__tests__/authorization-media.integration.test.ts` — supplies a dedicated test key for Vault fixtures.
- `artifacts/api-server/src/__tests__/integrity-cleanup.integration.test.ts` — verifies distinct duplicate intentions move into free slots.
- `artifacts/api-server/src/__tests__/object-security.test.ts` — verifies upload sizes, owner-only oversize deletion and safe Sentry error reporting.
- `artifacts/api-server/src/__tests__/security-boundary.test.ts` — recognizes explicit read-resource IDs on media-access requests.
- `artifacts/api-server/src/__tests__/security-hardening.integration.test.ts` — updates consent, proxy and signed-media compatibility assertions.
- `artifacts/api-server/src/__tests__/phase3a-rules.test.ts` — covers cleanup, dates, ranges, capabilities, error redaction, encryption and caps.
- `artifacts/api-server/src/__tests__/phase3a.integration.test.ts` — covers circles, visibility, media resources, AI controls and Vault migration.

### Mobile

- `artifacts/mobile/app/_layout.tsx` — registers invitation screens in the existing router.
- `artifacts/mobile/app/(auth)/_layout.tsx` — resumes pending invitations after sign-in/sign-up.
- `artifacts/mobile/app/(tabs)/ai-affirmations.tsx` — gates generation on consent and avoids duplicate affirmation saves.
- `artifacts/mobile/app/(tabs)/ai-chat.tsx` — displays consent/limit failures and first-use consent.
- `artifacts/mobile/app/(tabs)/ai-coach.tsx` — adds consent/refresh controls and fixes the complete Today label.
- `artifacts/mobile/app/(tabs)/life/circles.tsx` — adds circle, member and invitation controls.
- `artifacts/mobile/app/(tabs)/life/family-tree.tsx` — uses signed photos and feature-scoped uploads.
- `artifacts/mobile/app/(tabs)/life/future.tsx` — sends plain unlock dates.
- `artifacts/mobile/app/(tabs)/life/index.tsx` — exposes My Circles from the existing Life hub.
- `artifacts/mobile/app/(tabs)/life/people.tsx` — renders refreshable signed People photos.
- `artifacts/mobile/app/(tabs)/life/tell-your-story.tsx` — plays authorized recordings and declares upload feature.
- `artifacts/mobile/app/(tabs)/life/timeline.tsx` — opens/renders authorized attachments and declares upload feature.
- `artifacts/mobile/app/(tabs)/life/vault.tsx` — opens authorized personal/family files through access URLs.
- `artifacts/mobile/app/(tabs)/memories.tsx` — uses signed album media, Vault references and scoped uploads.
- `artifacts/mobile/app/(tabs)/memos.tsx` — refreshes signed recording URLs and declares upload feature.
- `artifacts/mobile/app/(tabs)/profile.tsx` — adds the AI switch, signed avatar and truthful full local-data cleanup.
- `artifacts/mobile/app/(tabs)/pulse.tsx` — renders signed media/author avatars and declares upload feature.
- `artifacts/mobile/app/invite/[token].tsx` — accepts deep-link invitations with auth handoff and safe errors.
- `artifacts/mobile/app/invite/index.tsx` — adds paste-code/link acceptance.
- `artifacts/mobile/components/AiConsentCard.tsx` — exact first-use disclosure and server consent action.
- `artifacts/mobile/components/AuthTokenBridge.tsx` — clears user queries and capability caches on account changes.
- `artifacts/mobile/components/SignedImage.tsx` — refreshes protected images without raw-URL fallback.
- `artifacts/mobile/components/TodayAffirmation.tsx` — respects consent/server caching and retains offline static fallback.
- `artifacts/mobile/hooks/useMediaAccess.ts` — resolves and refreshes media as the app resumes.
- `artifacts/mobile/utils/accountCleanup.ts` — clears app storage, directories, secure keys and caches after confirmed deletion.
- `artifacts/mobile/utils/aiErrors.ts` — presents consent, disabled and quota responses consistently.
- `artifacts/mobile/utils/inviteToken.ts` — parses and persists pending invite handoffs.
- `artifacts/mobile/utils/media.ts` — normalizes signed and legacy media URLs.
- `artifacts/mobile/utils/signedMedia.ts` — deduplicates refreshes and isolates capabilities across account changes.
- `artifacts/mobile/__tests__/__mocks__/api-client-react.ts` — adds mocks for new generated hooks and calls.
- `artifacts/mobile/__tests__/profile-account-deletion.test.tsx` — tests successful/failed deletion ordering and cleanup.
- `artifacts/mobile/__tests__/root-layout-auth-bridge.test.tsx` — tests account-switch cache isolation without changing token handoff.
- `artifacts/mobile/__tests__/phase3a-client.test.tsx` — covers new client helpers and required disclosure.
- `artifacts/mobile/__tests__/phase3a-gaps.test.tsx` — covers media retry races and complete sandbox cleanup failures.

### Web

- `artifacts/web/src/App.tsx` — adds public invite/private circle routes, auth resumption and capability-cache invalidation.
- `artifacts/web/src/components/ai-consent.tsx` — exact consent disclosure and server-backed AI switch.
- `artifacts/web/src/components/layout.tsx` — exposes circles and renders a signed sidebar avatar.
- `artifacts/web/src/components/signed-media.tsx` — refreshable protected image/audio/open helpers.
- `artifacts/web/src/contexts/recorder-context.tsx` — declares memo feature for recording uploads.
- `artifacts/web/src/lib/invite.ts` — pending-token persistence, share/copy and server-code messages.
- `artifacts/web/src/lib/media.ts` — shared signed/legacy media presentation helpers.
- `artifacts/web/src/lib/signed-media-core.ts` — deduplicated, expiring, account-isolated capability cache.
- `artifacts/web/src/lib/phase3a.test.ts` — tests invitation parsing and initial client behavior.
- `artifacts/web/src/lib/phase3a-gaps.test.tsx` — tests refresh races, feature declarations and exact consent UI.
- `artifacts/web/src/pages/circles.tsx` — circle creation, member management and invitation sharing/pasting.
- `artifacts/web/src/pages/invite.tsx` — public invite landing and post-sign-in explicit acceptance.
- `artifacts/web/src/pages/family-tree.tsx` — signed photos and family-tree upload declarations.
- `artifacts/web/src/pages/future.tsx` — sends plain calendar unlock dates.
- `artifacts/web/src/pages/legacy-letters.tsx` — declares the legacy-letter upload feature.
- `artifacts/web/src/pages/memories.tsx` — protected album media and Vault-backed items.
- `artifacts/web/src/pages/memos.tsx` — protected audio playback/download.
- `artifacts/web/src/pages/people.tsx` — signed People photos and upload feature declaration.
- `artifacts/web/src/pages/profile.tsx` — AI settings/disclosure and signed avatar.
- `artifacts/web/src/pages/pulse.tsx` — signed author/post media and feature-scoped uploads.
- `artifacts/web/src/pages/tell-your-story.tsx` — signed audio and story upload declaration.
- `artifacts/web/src/pages/timeline.tsx` — signed attachment viewing and timeline upload declaration.
- `artifacts/web/src/pages/vault.tsx` — authorized preview/download and family file opening.
- `artifacts/web/vitest.config.ts` — automatic JSX transform for component tests.

### Shared schemas, generated contracts and maintenance

- `lib/api-spec/openapi.yaml` — defines circles, consent/settings, media capabilities, new response fields and upload inputs.
- `lib/api-client-react/src/generated/api.ts` — regenerated request functions and React Query hooks.
- `lib/api-client-react/src/generated/api.schemas.ts` — regenerated API TypeScript models.
- `lib/api-zod/src/generated/api.ts` — regenerated validation contracts.
- `lib/db/src/cleanup-cli.ts` — prints the target and uses guarded explicit maintenance flags.
- `lib/db/src/index.ts` — exports maintenance option parsing.
- `lib/db/src/integrity-cleanup.ts` — distinct intention relocation, bounded gratitude merges, length reporting and lock timeout.
- `lib/db/src/maintenance-options.ts` — shared dry-run/apply, host-match and acknowledgment checks.
- `lib/db/src/schema/ai-usage.ts` — persistent local-day AI quota/cache rows.
- `lib/db/src/schema/circles.ts` — named circles, memberships and hashed invitations.
- `lib/db/src/schema/index.ts` — exports new schema tables.
- `lib/db/src/schema/media-uploads.ts` — records declared upload ownership/type/size limits.
- `lib/db/src/schema/memory-collections.ts` — adds the Vault-reference column.
- `lib/db/src/schema/users.ts` — adds server-stored AI consent/enabled state.
- `lib/object-storage-web/src/index.ts` — exports the feature-aware upload request builder.
- `lib/object-storage-web/src/use-upload.ts` — passes optional per-feature upload declarations.
- `pnpm-lock.yaml` — synchronizes the tsx CLI dependency.
- `pnpm-workspace.yaml` — pins the existing compatible tsx catalog entry; pnpm normalized formatting, with other settings/overrides unchanged.
- `.agents/memory/MEMORY.md` — indexes the durable circle privacy decision.
- `.agents/memory/circle-privacy-boundary.md` — records why invitations authorize pairs rather than an entire implicit group.
- `docs/phase3a-report.md` — this implementation, verification, setup and rollout report.
