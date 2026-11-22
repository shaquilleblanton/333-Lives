# Phase 1 API security review

## Scope and release state

All 153 method/path registrations in `src/routes` were reviewed. No UI or native
app source changes, production database writes, new database columns, or publish
operations are part of this change. Integration tests use the development database
and remove their own fixture rows.

All JSON write routes now have explicit field policies in `inputPolicy.ts`.
Forbidden/unknown fields are silently stripped before validation, preserving
legacy full-row request payloads. A policy-coverage test detects new unlisted
write routes. Valid forbidden-only resource edits return the existing row as a
successful no-op rather than issuing an empty SQL UPDATE.

## Important compatibility and scope decisions

- The shipped web recorder uses `audio/webm`, `audio/ogg` and Opus. These are
  explicitly allowed in addition to the requested audio formats. Rejecting them
  would break existing web recording; no wildcard media MIME types are allowed.
- Video is allowed only on the existing video message / legacy letter surfaces.
- Life-event uploads accept photo and voice attachments only. New `doc`
  attachments are rejected per the requested media-only restriction. Existing
  document attachments remain readable and are preserved when omitted on edit.
- Clerk's installed verifier rejects an absent `azp` if `authorizedParties` is
  supplied. Browser requests receive the origin allow-list directly. No-Origin
  requests undergo normal Clerk signature verification, then the same allow-list
  is applied to any **verified** `azp` claim. A missing native claim is accepted.
  No unsigned token payload is used for authorization. A real, locally signed
  RSA JWT regression test covers native, foreign-azp and tampered tokens.
- The 300 requests/minute/user limiter is in-process, keyed by verified Clerk
  identity, with expired-entry cleanup. In an autoscaled deployment its counters
  are per instance, not a cluster-wide quota. It is not an AI billing limit.
- MIME enforcement checks stored object metadata at association time, not file
  signature/magic bytes or malware scanning. Unknown types are served as downloads
  with `nosniff`. Vault retains arbitrary encrypted document upload/download.
- Web HTML is served by a separate artifact. Helmet is scoped to `/api`, CSP is
  disabled there, and Clerk's byte-streaming proxy remains ahead of body parsing.
- No schema push is required: shared-schema changes are validation-only.

## Routes whose existing authorization/gating was already safe

“Already safe” below refers to the listed authorization or privacy property,
not an assertion that all prior input validation was sufficient. Shared origin,
rate, input and header middleware now also applies where appropriate.
All paths have the `/api` prefix.

### Owner-scoped reads (existing predicates retained)

- `GET /users/me`
- `GET /affirmations`, `GET /affirmations/today`
- `GET /events`
- `GET /family-members`, `GET /family-members/:id`,
  `GET /family-members/:memberId/moments`
- `GET /feedback` (own submissions)
- `GET /goals`
- `GET /gratitude`, `GET /gratitude/today`
- `GET /habits`
- `GET /intentions`, `GET /intentions/history`
- `GET /journal`, `GET /journal/today`
- `GET /legacy-letters`, `GET /legacy-letters/:id`
- `GET /life-events`
- `GET /memory-collections`, `GET /memory-collections/:id`,
  `GET /memory-collections/:id/items` (collection checked before child read)
- `GET /people`, `GET /people/reminders`, `GET /people/:id`,
  `GET /people/:personId/moments`
- `GET /story-answers`
- `GET /tasks`
- `GET /vault`, `GET /vault/:id`, `GET /vault-contacts`
- `GET /voice-memos`
- `GET /workouts`, `GET /workouts/:id`
- `GET /anthropic/conversations`, `GET /anthropic/conversations/:id`,
  `GET /anthropic/conversations/:id/messages` (owned conversation checked)

### Existing delete authorization retained

- `DELETE /anthropic/conversations/:id`
- `DELETE /community/:id`
- `DELETE /events/:id`
- `DELETE /family-members/:id`
- `DELETE /goals/:id`
- `DELETE /gratitude/:id`
- `DELETE /habits/:id`
- `DELETE /intentions/:id`
- `DELETE /journal/:id`
- `DELETE /legacy-letters/:id`
- `DELETE /life-events/:id`
- `DELETE /memory-collections/:id`,
  `DELETE /memory-collections/:id/items/:itemId`
- `DELETE /messages/:id`
- `DELETE /people/:id`
- `DELETE /pulse/posts/:id`, `DELETE /pulse/posts/:id/react`
- `DELETE /story-answers/:chapterId/:promptId`
- `DELETE /tasks/:id`
- `DELETE /vault/:id`, `DELETE /vault-contacts/:id`
- `DELETE /voice-memos/:id`
- `DELETE /workouts/:id`, `DELETE /workouts/:id/blocks/:blockId`

Moment deletes already scoped the moment to its owner. Their predicates now
also require the parent ID in the URL to match the child row.

### Existing dedicated actions / special surfaces retained

- `GET /healthz`: public liveness only.
- `GET /storage/public-objects/*filePath`: intentionally public asset search,
  not the private upload namespace.
- `GET /storage/objects/*path`: sign-in and object ACL checked before serving.
- `POST /storage/uploads/request-url`: sign-in required; ownership encoded into
  issued upload path. Added input boundary; upload-purpose behavior retained.
- `POST /storage/uploads/cleanup`: sign-in, upload-purpose/owner and association
  checks already present. Added input boundary; protected cleanup behavior retained.
- `GET /messages`, `GET /messages/:id`, `POST /messages`,
  `POST /messages/:id/unlock`: existing safe presentation / ownership, date and
  passcode gates retained. Never returns a stored passcode hash.
- `POST /habits/:id/checkin`: parent habit owner checked; date server-derived.
- `POST /intentions/celebrate`: recalculates from signed-in user's intentions.
- `POST /legacy-letters/:id/seal`, `POST /legacy-letters/:id/unseal`: owned letter,
  server-generated seal/status transitions.
- `POST /workouts/:id/blocks`, `PUT /workouts/:id/blocks/reorder`,
  `PUT /workouts/:id/blocks/:blockId`: owned session / child membership checked;
  explicit input boundaries now prevent reparenting.
- `POST /memory-collections/:id/items`,
  `PATCH /memory-collections/:id/items/:itemId`,
  `POST /memory-collections/:id/items/reorder`: owned collection / child scoping
  already present. Added media claims, typed edits, limits and no-op handling.
- `GET /community`, `GET /community/:id`, `POST /community/:id/respond`:
  circle-scoped, private events excluded, locked details masked, RSVP status-only.
- `GET /pulse/feed`, `GET /pulse/circle`, `GET /pulse/posts/:id/media`,
  `PUT /pulse/posts/:id/react`: existing explicit circle/own-post checks retained.
  Media now streams; stored media paths remain hidden behind the proxy.
- `GET /vault/:id/file`: owned or accepted-family shared items only; vault object
  path scoped to row owner/item before decryption. Error forwarding hardened.
- `GET /vault/family/items`, `GET /vault/family/members`,
  `POST /vault/family/invite`, `GET /vault/family/invites`,
  `DELETE /vault/family/invites/:inviteId`,
  `POST /vault/family/invite/:token/accept`,
  `DELETE /vault/family/members/:linkId`: existing invite TTL, one-time acceptance,
  family-link scoping, persistent guessing throttle and revocation retained.
- `POST /vault-contacts`, `PATCH /vault-contacts/:id`: existing user/priority
  scoping retained; explicit body policy additionally strips client ownership.
- `POST /feedback`: existing privilege-field omission retained.
- `GET /feedback/all`, `PATCH /feedback/:id`,
  `PATCH /people/:id/circle-link`, `POST /admin/purge-cache`: owner-only gates.
- `POST /anthropic/conversations`,
  `POST /anthropic/conversations/:id/messages`: user derived from sign-in;
  conversation owner checked before message create. Added text/input limits.
- `POST /anthropic/affirmations/generate`: profile/context already user-scoped.

## Routes with substantive security corrections

- Ordinary resource writes: explicit editable fields; user and immutable parents
  stripped. Selected shared update schemas also use explicit picks.
- `GET /dashboard`: metadata-only upcoming messages; own-habit check-in query.
- `GET /anthropic/coach`: own-habit check-in query.
- `GET /review/:year`: relationship moments counted by moment owner as well as
  joined person owner.
- `POST /people/:personId/moments`,
  `POST /family-members/:memberId/moments`: verify parent owner before insertion.
- `PUT /people/:personId/moments/:id`,
  `PUT /family-members/:memberId/moments/:id`: parent binding immutable; URL parent
  included in update predicate.
- `POST /memory-collections`: verify any supplied person belongs to current user.
- Profile, people, family, album and life-event media writes: owner/type validation
  and normalized object association before storing references.
- `PUT /legacy-letters/:id`: refuses sealed/delivered content edits until unsealed.
- `POST /vault/:id/upload`: raw parser now runs only after sign-in.
- `POST /vault`: client cannot attach arbitrary `fileUrl`, MIME or size metadata.
- `DELETE /users/me`: storage cleanup receives deleting user's ID and skips
  foreign-owned uploads; encrypted vault paths are checked against the owner.
- `PUT /life-events/:id`: omitted media list no longer applies create-only `[]`.
- `POST /pulse/posts`: normalized rather than pre-normalization media path stored.
- First-login provisioning: unverified email stored only as identity placeholder.

## Validation

- Workspace typecheck covers shared libraries, API, mobile, web, sandbox and scripts.
- API tests cover ownership, sealed dashboard messages, media ownership/types,
  signed native JWTs without azp, foreign azp rejection, no-Origin CORS, unknown
  Origin rejection, pre-body upload rejection, safe errors, immutable parents,
  limits, review/coach scoping and no-op legacy edits.
- Web and mobile suites run without changing their application source.
- Mobile suite uses a 15-second CLI test timeout for verification after an initial
  five-second timeout during competing checks; no mobile test/config code changed.

### Recorded results

| Check | Result |
| --- | --- |
| `pnpm run typecheck` | Passed across the workspace |
| API full suite | 14 files, 190 tests passed |
| Security boundary/integration recheck after date-range edge fix | 2 files, 106 tests passed |
| Web full suite | 2 files, 31 tests passed |
| Mobile full suite, serial with 15-second timeout | 19 files, 165 tests passed |
| API production-style build / start | Passed in development workflow |
| `GET /api/healthz` | 200 JSON, `{"status":"ok"}` |
| Live development security headers | `nosniff`, `DENY`, `no-referrer`; no API CSP |
| `git diff --check` | Passed |

No installed physical TestFlight binary or real production session was exercised.
The real Clerk JWT verifier was exercised locally with signed test keys.
Mobile tests still print existing React `act(...)` environment warnings.

## Complete file-change inventory

Paths below are relative to the repository root.

| File | Change |
| --- | --- |
| `artifacts/api-server/package.json` | Added Helmet dependency. |
| `pnpm-lock.yaml` | Locked Helmet and synchronized dependency graph. |
| `artifacts/api-server/src/app.ts` | Scoped headers, exact CORS, verified-party middleware, per-user limits, post-auth vault parsing. |
| `artifacts/api-server/src/middlewares/inputPolicy.ts` | New exhaustive writable-field policies and input/date/length validation. |
| `artifacts/api-server/src/middlewares/writeGuards.ts` | New immutable-parent, media-ownership/type and compatible no-op guards. |
| `artifacts/api-server/src/middlewares/security.ts` | New origin, native-compatible verified-party and rate-limit helpers. |
| `artifacts/api-server/src/middlewares/auth.ts` | Placeholder unverified emails, no token-prefix logging, centralized unexpected errors. |
| `artifacts/api-server/src/middlewares/errorHandler.ts` | Generic 5xx responses with real errors logged and reported to Sentry. |
| `artifacts/api-server/src/lib/mediaTypes.ts` | New explicit MIME allow-lists and safe serving headers. |
| `artifacts/api-server/src/lib/objectStorage.ts` | Check object MIME/owner on association, attachment headers, owner-aware deletion. |
| `artifacts/api-server/src/lib/params.ts` | Reject IDs outside PostgreSQL integer range. |
| `artifacts/api-server/src/routes/index.ts` | Mount global authenticated input and write guards. |
| `artifacts/api-server/src/routes/anthropic.ts` | Scope coach check-ins and centralize non-streaming unexpected errors. |
| `artifacts/api-server/src/routes/dashboard.ts` | Metadata-only upcoming messages and own-habit check-in query. |
| `artifacts/api-server/src/routes/family-members.ts` | Explicit moment updates and URL-parent predicates. |
| `artifacts/api-server/src/routes/legacy-letters.ts` | Refuse content edits until sealed letter is unsealed. |
| `artifacts/api-server/src/routes/memory-collections.ts` | Explicit collection/item edits and compatible empty item updates. |
| `artifacts/api-server/src/routes/messages.ts` | Restrict video association to the existing video message type. |
| `artifacts/api-server/src/routes/people.ts` | Use explicit profile schema instead of destructuring forbidden update fields. |
| `artifacts/api-server/src/routes/pulse.ts` | Store normalized media and stream proxy responses with private caching. |
| `artifacts/api-server/src/routes/relationship-moments.ts` | Bind moment update/delete to URL parent and owner. |
| `artifacts/api-server/src/routes/review.ts` | Aggregate relationship moments by their own user ownership. |
| `artifacts/api-server/src/routes/storage.ts` | Post-auth upload/cleanup policy and centralized unexpected errors. |
| `artifacts/api-server/src/routes/users.ts` | Explicit profile writes, owner-aware cleanup and centralized deletion errors. |
| `artifacts/api-server/src/routes/vault.ts` | Forward unexpected download errors to safe central handler. |
| `artifacts/api-server/src/routes/voice-memos.ts` | Reject duration overflow before SQL. |
| `artifacts/api-server/src/routes/workouts.ts` | Handle empty block edits without an empty SQL update. |
| `artifacts/api-server/src/__tests__/security-boundary.test.ts` | Field-policy coverage, limits, dates, native JWT, CORS and MIME regressions. |
| `artifacts/api-server/src/__tests__/security-hardening.integration.test.ts` | Real-DB authorization, sealed data, parents, media, upload order and query-scoping regressions. |
| `artifacts/api-server/src/__tests__/object-security.test.ts` | Real storage-service ownership/MIME logic and safe error handling tests. |
| `artifacts/api-server/src/__tests__/account-deletion.integration.test.ts` | Assert owner ID is passed into file cleanup. |
| `artifacts/api-server/src/__tests__/jit-provisioning.test.ts` | Assert unverified identity gets placeholder without claiming another email. |
| `lib/db/src/schema/affirmations.ts` | Explicit editable affirmation fields. |
| `lib/db/src/schema/community.ts` | Explicit editable calendar fields. |
| `lib/db/src/schema/events.ts` | Explicit editable event fields. |
| `lib/db/src/schema/family-members.ts` | Explicit member and moment update fields. |
| `lib/db/src/schema/goals.ts` | Explicit editable goal fields. |
| `lib/db/src/schema/gratitude.ts` | Explicit editable gratitude fields. |
| `lib/db/src/schema/habits.ts` | Explicit editable habit fields. |
| `lib/db/src/schema/intentions.ts` | Explicit intention edits without date or ownership. |
| `lib/db/src/schema/journal.ts` | Explicit editable journal fields. |
| `lib/db/src/schema/legacy-letters.ts` | Remove server-controlled seal/status/delivery fields from writable schemas. |
| `lib/db/src/schema/life-events.ts` | Keep omitted media untouched on partial edits. |
| `lib/db/src/schema/messages.ts` | Explicit editable message fields, without ownership. |
| `lib/db/src/schema/people.ts` | Explicit editable person profile fields. |
| `lib/db/src/schema/relationship-moments.ts` | Explicit moment edits without parent/ownership. |
| `lib/db/src/schema/users.ts` | Only name, avatar and bio can be edited through profile schema. |
| `lib/db/src/schema/voice-memos.ts` | Rename-only memo update schema. |
| `lib/db/src/schema/workouts.ts` | Explicit session/block updates without ownership/reparenting. |
| `lib/api-spec/openapi.yaml` | Add dashboard UpcomingMessage metadata-only response contract. |
| `lib/api-client-react/src/generated/api.schemas.ts` | Regenerate dashboard metadata response types. |
| `lib/api-client-react/src/generated/api.ts` | Regenerate API client against the corrected response contract. |
| `lib/api-zod/src/generated/api.ts` | Regenerate dashboard response validation. |
| `artifacts/api-server/SECURITY_REVIEW.md` | This scope, route audit, decisions, validation and inventory. |
| `.agents/memory/MEMORY.md` | Index the user's durable API compatibility requirement. |
| `.agents/memory/api-compatibility.md` | Preserve the installed-client compatibility contract for future work. |
