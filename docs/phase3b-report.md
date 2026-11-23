# Phase 3B implementation report

Date: 2026-11-23

## Summary

Implemented the requested mobile changes and matching web fixes while retaining the dark/gold theme, fonts and existing navigation structure. Added regression coverage and fixed two startup/onboarding defects discovered during verification.

**No publishing, EAS build, native binary build, production database access or schema migration was performed.** No Clerk tenant/provider settings, keys, Sentry configuration or database models were changed. Existing installed clients retain their request and response contracts.

## Verification

| Check | Final result |
| --- | --- |
| `pnpm run typecheck` | Passed: shared libraries, API, mobile, web, mockup sandbox and scripts |
| `pnpm --filter @workspace/api-server run test` | 285 passed, 19 test files |
| `pnpm --filter @workspace/mobile run test --runInBand --testTimeout=15000` | 242 passed, 34 suites |
| `pnpm --filter @workspace/web run test` | 75 passed, 6 test files |
| Total | **602 passed across 59 suites/test files; no failures** |
| OpenAPI client/Zod generation | Passed; shared declarations rebuilt |
| Development services | API, Vite and Metro started successfully; development health and web requests returned 200 |

The full suites include existing security, ownership, cleanup, account-deletion and compatibility tests, not only the new tests. Expected denial-path API logs and existing React Native test warnings are not test failures.

### Browser evidence

One focused, signed-in web Today journey at phone width confirmed:

- Saving only the first intention by blur persists across reload, leaves slots two and three editable and shows zero of three complete without celebrating.
- Habit check-in uses POST; choosing a different mood uses exactly one PATCH, without deleting/recreating the check-in; tapping again undoes it with DELETE.
- Reload preserves the undone habit and saved intention.
- Only the generated test records were removed afterward. A cleanup request without `x-timezone` correctly returned 409 rather than changing a past day; retrying with the browser's timezone succeeded.

Expo web preview initially revealed an existing `No QueryClient set` startup crash. Moving the authentication bridge inside the query provider fixed it. A targeted browser reload confirmed onboarding rendered without the error boundary. New real-root tests retain the real query provider so mocks cannot hide this failure again.

The initial first-run route check could not progress past the tour. Investigation found that the root redirected to onboarding even while already on that path; this self-redirect was removed, explicit pager measurements and accessible button roles were added, and Skip now proceeds directly to signup.

**Final focused recheck passed:** in a fresh signed-out Expo web context, Next advanced through all four slides, and one Get Started press opened `/sign-up` with “Begin your legacy” and the 13+/EEA 16+ age confirmation. It did not show returning-user sign-in, bounce back to onboarding or log application errors. No credentials or registration were submitted. Browser verification is not a substitute for testing a compiled app on an iPhone or Android device.

## Requested coverage and decisions

1. **Date/time inputs:** added the SDK-compatible community picker for native date, time and datetime fields. Tasks, Schedule, Community, Future Messages, dated letters, Timeline, People, Family, goals, workouts and moments use it. Timeline preserves approximate year/month input. Both the web app and Expo web use real HTML date/time inputs.
2. **Back behavior:** added labelled 44-point back controls on hidden/pushed screens, with useful fallback destinations. Review no longer receives both the automatic native header and its custom header.
3. **Local dates:** one shared implementation supplies calendar-day parsing, formatting and arithmetic. Day keys use the local day; `x-timezone` is resolved for every request. Actual Schedule/Community instants still use ISO timestamps; React list keys may also use ISO without becoming API day keys.
4. **Today:** local clock drives its date; foreground/day changes refetch intentions, habits, dashboard and reminders. Individual lines save on blur/Done, duplicate submissions are guarded, one line can begin the day, and the completion/streak rule remains three of three. Past-day conflicts show a friendly message and refresh Today.
5. **Habits:** both surfaces share check-in/undo/mood actions and haptics. Long press exposes Great/Okay/Struggling and preserves Edit/Delete. A narrow owner-scoped PATCH changes an existing mood atomically; the old POST remains idempotent for installed-client retries.
6. **Media:** album voice playback works; Timeline has signed thumbnails, full-screen photos and playable voice attachments. Existing Future recordings and saved Legacy recordings now use signed playback, including exports. A new recording that has not been saved continues to preview from its local URI/blob.
7. **People:** add/edit dates include birthday, anniversary and in-memory date; detail shows notes and dates; moments have a selected date and confirmed deletion. Existing unknown-birth-year conventions were retained.
8. **Editing/deletion:** goals, journals and Schedule gained the missing edit controls, with goal/journal deletion and confirmed Future Message deletion. Existing owner-scoped endpoints were reused.
9. **Workouts:** session planning saves the selected date and preserves the future day being viewed, allowing Upcoming to populate.
10. **Community:** all nine server categories are selectable, including Request, Open Day and Other. Picker times are combined with their local dates into real timestamps accepted by the API; old `HH:mm` rows remain displayable.
11. **Honest promises:** new Future Messages are text-only; older recordings remain playable. New letters offer manual/date options only, clearly describing opening for the author rather than recipient delivery. Older milestone/if-gone modes retain honest labels. Obvious in-screen client-encryption/automatic-delivery claims were removed; help/policy rewrites were not expanded into this phase.
12. **Moderation:** server blocks are authoritative. The old device-wide block list is claimed by one account, migrated once with partial-failure retries and not inherited by later accounts. Reports use reasons and the proper endpoint. Profile opens Blocked People with confirmed unblocking. Names use only already-authorized data, otherwise “Person #id.”
13. **Authentication:** email-code, authenticator, text-message, backup-code and new-device steps are surfaced instead of silently stopping. Password recovery sends an email code, verifies it and then accepts a matching new password. Age confirmation is signup-only. New Google identities are routed through signup age confirmation before activation; pending activation stays in memory, not app storage. Onboarding targets signup and updates the root's cached onboarding gate, even if saving the local flag fails. Pending circle invites are read without being consumed during authentication.
14. **Version:** mobile shows the configured version plus the installed native build number when available, falling back to platform config. Web shows the product version read at build time, without bundling the full mobile configuration.
15. **Streak:** legend lists only rendered states. Existing coach Today-pill behavior was retained.
16. **Accessibility:** touched controls have descriptive labels/roles, minimum 44-point/pixel targets and system text scaling where layout permits. New native picker panels/forms scroll; web controls support focus/keyboard use and no longer rely exclusively on hover.

### Narrow server/API additions

- `PATCH /habits/:id/checkin`: validates mood, scopes ownership, updates today's existing row under the same lock as check-in/undo and never changes note/date/parent. Missing check-in returns 409; unauthorized/foreign/invalid requests are covered by tests.
- Existing media issuance/streaming now accepts `message` and `legacy-letter` references. Legacy recordings remain owner-only.
- Sealed Future Messages never receive recording links. Correct passcode/date validation can issue a one-hour signed playback capability; generic re-issuance cannot bypass a passcode. An expired protected recording requires unlocking again. Old raw response fields remain available under their existing authorization rules for installed clients.
- No schema changes or database rollout steps are needed for these additions.

## Native dependency and remaining verification

**New native dependency:** `@react-native-community/datetimepicker` **8.4.4**, installed through Expo's SDK-compatible installer, with its Expo config plugin and lockfile updates.

The next iOS and Android binary builds must include it. A JavaScript-only update cannot add a missing native module to an installed TestFlight/store binary. This phase deliberately did not run those builds, change version/build numbers or publish.

Limitations and work not performed:

- No simulator/physical-device validation of picker sheets, haptics, audio codecs/system video playback, Dynamic Type, VoiceOver/TalkBack or real OS foreground events. Automated tests stub these native bridges.
- Real email/SMS delivery, enrolled MFA devices and password recovery against live credentials were not exercised. The actual SDK method/status contracts have regression tests, and no provider configuration was changed.
- Clerk's optional `needs_protect_check`/unsupported provider-only challenges receive an explicit recovery screen rather than a silent no-op or attempted bypass. An embedded native Protect CAPTCHA challenge UI was not implemented; that provider-specific path remains recovery-only.
- New Future video creation and automatic Legacy recipient delivery remain intentionally unavailable, as requested. Older Future videos open through the system player on mobile and signed video playback on web.
- Browser checks cover the specific journeys above, not every signed-in screen. All other screen checks are type/unit/component/API checks.
- No new secrets are required by Phase 3B.

## Every changed file

Paths are relative to the repository root. This inventory includes generated clients, tests and project notes.

### API

| File | Change |
| --- | --- |
| `artifacts/api-server/src/__tests__/phase3b.integration.test.ts` | Added owner/mood/idempotency and sealed/passcode/Legacy signed-recording regressions. |
| `artifacts/api-server/src/lib/media-access.ts` | Added owner-checked message/Legacy references and signed unlock capability validation. |
| `artifacts/api-server/src/middlewares/inputPolicy.ts` | Allow-listed only mood on the new check-in PATCH. |
| `artifacts/api-server/src/middlewares/media-responses.ts` | Decorated persisted Legacy recordings with signed access URLs. |
| `artifacts/api-server/src/routes/habits.ts` | Added atomic, owner-scoped updates to today's check-in mood. |
| `artifacts/api-server/src/routes/media.ts` | Validated signed message grants and authorized request-time media issuance. |
| `artifacts/api-server/src/routes/messages.ts` | Returned recording capabilities only when the message is authorized to open. |

### Mobile application and configuration

| File | Change |
| --- | --- |
| `artifacts/mobile/app.json` | Registered the native date-picker plugin; installer normalized JSON escaping. |
| `artifacts/mobile/package.json` | Added date picker 8.4.4 without upgrading Expo/React Native. |
| `artifacts/mobile/app/_layout.tsx` | Fixed query-provider ordering and onboarding redirect loops; suppressed duplicate Review header. |
| `artifacts/mobile/app/(auth)/_layout.tsx` | Preserved pending invites while resuming authentication. |
| `artifacts/mobile/app/(auth)/sign-in.tsx` | Wired verification/reset screens, removed returning-user age gate and improved accessible navigation. |
| `artifacts/mobile/app/(auth)/sign-up.tsx` | Kept age gating on registration, handled pending Google signup and improved errors/navigation. |
| `artifacts/mobile/app/(tabs)/_layout.tsx` | Registered Blocked People as a hidden route without adding a visible tab. |
| `artifacts/mobile/app/(tabs)/ai-chat.tsx` | Added consistent list/conversation back controls and labels. |
| `artifacts/mobile/app/(tabs)/blocked-people.tsx` | Added server-backed block list, retry/empty states and confirmed unblocking. |
| `artifacts/mobile/app/(tabs)/feedback.tsx` | Added accessible back control and Profile fallback. |
| `artifacts/mobile/app/(tabs)/habits.tsx` | Unified tap/undo/mood behavior while retaining confirmed editing/deletion. |
| `artifacts/mobile/app/(tabs)/index.tsx` | Added per-line intention saves, local clock/rollover refresh and past-day recovery. |
| `artifacts/mobile/app/(tabs)/life/calendar.tsx` | Added event editing and native local date/time selection. |
| `artifacts/mobile/app/(tabs)/life/community.tsx` | Added native date/time inputs, valid timestamp writes and all categories. |
| `artifacts/mobile/app/(tabs)/life/family-tree.tsx` | Added date pickers, local moment dates and accessible confirmed actions. |
| `artifacts/mobile/app/(tabs)/life/future.tsx` | Added date picker, text-only creation, confirmed deletion and signed older-recording playback. |
| `artifacts/mobile/app/(tabs)/life/gratitude.tsx` | Replaced UTC day/streak keys with local calendar keys. |
| `artifacts/mobile/app/(tabs)/life/growth.tsx` | Added goal/journal edit-delete controls and date pickers. |
| `artifacts/mobile/app/(tabs)/life/legacy-letters.tsx` | Restricted new trigger choices, corrected promises and used signed persisted recording playback/export. |
| `artifacts/mobile/app/(tabs)/life/people.tsx` | Added relationship dates, saved-note display and dated/deletable moments. |
| `artifacts/mobile/app/(tabs)/life/tasks.tsx` | Added due-date picker and local today grouping. |
| `artifacts/mobile/app/(tabs)/life/tell-your-story.tsx` | Added consistent accessible back control. |
| `artifacts/mobile/app/(tabs)/life/timeline.tsx` | Added exact/approximate dates, signed photo viewer, playable audio and back control. |
| `artifacts/mobile/app/(tabs)/life/workouts.tsx` | Planned sessions on selected dates using local day keys. |
| `artifacts/mobile/app/(tabs)/memories.tsx` | Played voice items in-app through signed media. |
| `artifacts/mobile/app/(tabs)/profile.tsx` | Linked Blocked People and displayed actual version/build information. |
| `artifacts/mobile/app/(tabs)/pulse.tsx` | Migrated server blocks and used reason-based post reporting. |
| `artifacts/mobile/app/(tabs)/streak.tsx` | Matched legend to rendered states and added sensible back navigation. |
| `artifacts/mobile/app/day-detail.tsx` | Used local date queries and accessible back/history fallback. |
| `artifacts/mobile/app/onboarding.tsx` | Added accessible, measured pager controls and signup-targeted Get Started/Skip actions. |
| `artifacts/mobile/app/review.tsx` | Added accessible back/history fallback while retaining existing presentation. |

### Mobile components and helpers

| File | Change |
| --- | --- |
| `artifacts/mobile/components/DateTimeField.tsx` | Added native iOS/Android pickers and real web date/time controls with cancel/clear behavior. |
| `artifacts/mobile/components/HeaderBackButton.tsx` | Wrapped the shared back control for hidden-tab fallback destinations. |
| `artifacts/mobile/components/ScreenBackButton.tsx` | Centralized labelled 44-point back/history fallback. |
| `artifacts/mobile/components/SignInChallenge.tsx` | Added verification, reset-password and recovery screens. |
| `artifacts/mobile/components/SignedAudioButton.tsx` | Added reusable signed audio playback and expired-access handling. |
| `artifacts/mobile/components/TodayHabitsStrip.tsx` | Reused shared check-in, undo and mood actions on Today. |
| `artifacts/mobile/hooks/useHabitActions.ts` | Centralized action guards, haptics, mood PATCH and invalidation. |
| `artifacts/mobile/hooks/useSignInSteps.ts` | Implemented Clerk status/factor/reset transitions with duplicate-submit protection. |
| `artifacts/mobile/utils/appVersion.ts` | Resolved real configured/native version and build labels. |
| `artifacts/mobile/utils/authNavigation.ts` | Resumed invites safely across native and decorated web navigation. |
| `artifacts/mobile/utils/inviteToken.ts` | Added non-consuming invite reads for authentication. |
| `artifacts/mobile/utils/moderation.ts` | Replaced device-only block authority with account-scoped server migration. |
| `artifacts/mobile/utils/onboarding.ts` | Persisted completion, notified the mounted root gate and navigated to signup despite storage failure. |
| `artifacts/mobile/utils/pendingSignup.ts` | Kept pending Google signup activation in memory until age confirmation. |

### Mobile tests

| File | Change |
| --- | --- |
| `artifacts/mobile/__tests__/__mocks__/api-client-react.ts` | Added/reset new mutation spies, shared date helpers and moderation fixtures. |
| `artifacts/mobile/__tests__/back-fallback.test.tsx` | Covered Review/day-detail accessible back and missing-history behavior. |
| `artifacts/mobile/__tests__/blocked-people-screen.test.tsx` | Covered list presentation and confirmed server unblocking. |
| `artifacts/mobile/__tests__/family-tree-crash-guards.test.tsx` | Updated date/moment confirmation regressions. |
| `artifacts/mobile/__tests__/first-signup-flow.test.tsx` | Tested real onboarding completion helper and signup routing under storage failure. |
| `artifacts/mobile/__tests__/future-media.test.tsx` | Covered signed older audio/video and passcode re-unlock. |
| `artifacts/mobile/__tests__/habit-actions.test.tsx` | Covered check-in/undo/mood routing, duplicate guards and haptics. |
| `artifacts/mobile/__tests__/habits-crash-guards.test.tsx` | Updated tap, mood sheet, checked-mood PATCH and delete tests. |
| `artifacts/mobile/__tests__/intentions-persist.test.tsx` | Covered blur/Done deduplication and friendly 409 handling. |
| `artifacts/mobile/__tests__/intentions-setup.test.tsx` | Expected local dates in individual intention saves. |
| `artifacts/mobile/__tests__/legacy-letter-media.test.tsx` | Covered signed audio/video export, missing-link minting and no raw fallback. |
| `artifacts/mobile/__tests__/memories-crash-guards.test.tsx` | Added the audio bridge mock needed by real playback controls. |
| `artifacts/mobile/__tests__/mobile-cleanup.test.tsx` | Preserved edit/delete/error checks against the new long-press sheet. |
| `artifacts/mobile/__tests__/onboarding-controls.test.tsx` | Exercised real Next/Get Started/Skip controls and explicit pager layout. |
| `artifacts/mobile/__tests__/phase3b-auth.test.tsx` | Covered Clerk verification/reset/status recovery, invite preservation and new-Google signup routing. |
| `artifacts/mobile/__tests__/phase3b-core.test.ts` | Covered block migration ownership/retries and version labels. |
| `artifacts/mobile/__tests__/phase3b-dates.test.tsx` | Covered approximate dates and date-clearing payloads. |
| `artifacts/mobile/__tests__/phase3b-forms.test.tsx` | Covered real picker cancel/commit/clear, Community timestamp writes and goal actions. |
| `artifacts/mobile/__tests__/pulse-crash-guards.test.tsx` | Expected proper report and server block endpoints. |
| `artifacts/mobile/__tests__/root-provider-order.test.tsx` | Rendered the real provider/bridge composition and guarded against onboarding redirect loops. |
| `artifacts/mobile/__tests__/signin-google-age-gate.test.tsx` | Asserted returning-user sign-in has no signup age checkbox. |
| `artifacts/mobile/__tests__/signup-age-gate.test.tsx` | Retained registration age safeguards with required storage mock. |
| `artifacts/mobile/__tests__/streak-screen.test.tsx` | Updated router mock for shared back behavior. |
| `artifacts/mobile/__tests__/timeline-crash-guards.test.tsx` | Drove picker-backed dates rather than obsolete typed date fields. |
| `artifacts/mobile/__tests__/today-refresh.test.tsx` | Covered foreground refresh and local-midnight draft/reset behavior. |

### Web

| File | Change |
| --- | --- |
| `artifacts/web/src/app-version.ts` | Exposed only the public product version to the UI. |
| `artifacts/web/src/components/approx-date-input.tsx` | Added exact/month/year Timeline precision controls. |
| `artifacts/web/src/components/confirm-delete.tsx` | Added reusable accessible deletion confirmation. |
| `artifacts/web/src/components/habit-check.tsx` | Shared check-in/undo/mood controls and atomic PATCH behavior. |
| `artifacts/web/src/components/layout.tsx` | Applied local-day rollover handling throughout the signed-in layout. |
| `artifacts/web/src/components/moderation.tsx` | Added report reasons, confirmed blocking and blocked-person management. |
| `artifacts/web/src/components/signed-media.tsx` | Added signed video playback beside existing signed audio/image helpers. |
| `artifacts/web/src/lib/local-calendar.test.ts` | Tested timezone/DST calendar helpers and per-request timezone headers. |
| `artifacts/web/src/lib/phase3b.test.tsx` | Covered new forms/payloads, moods, signed message/letter sources and Community timestamps. |
| `artifacts/web/src/lib/today.ts` | Added live local clock, rollover invalidation and conflict helpers. |
| `artifacts/web/src/pages/calendar.tsx` | Added accessible event editing and local datetime conversion. |
| `artifacts/web/src/pages/community.tsx` | Added missing category filters, valid picker timestamp writes and accessible close controls. |
| `artifacts/web/src/pages/family-tree.tsx` | Used local dates and accessible moment actions. |
| `artifacts/web/src/pages/future.tsx` | Added confirmed deletion and signed older audio/video playback. |
| `artifacts/web/src/pages/gratitude.tsx` | Sent a real local calendar day instead of a full UTC timestamp. |
| `artifacts/web/src/pages/growth.tsx` | Added goal/journal edit-delete controls and target-date selection. |
| `artifacts/web/src/pages/home.tsx` | Added per-line intention persistence, live local date/time and shared Today habits. |
| `artifacts/web/src/pages/legacy-letters.tsx` | Restricted new trigger choices, corrected delivery claims and signed saved recording playback. |
| `artifacts/web/src/pages/memories.tsx` | Improved signed-media controls, labels and keyboard/touch visibility. |
| `artifacts/web/src/pages/people.tsx` | Replaced typed birthday fields with native dates and improved moment controls. |
| `artifacts/web/src/pages/profile.tsx` | Added blocked people management and actual product version. |
| `artifacts/web/src/pages/pulse.tsx` | Added server reports/blocking with accessible controls. |
| `artifacts/web/src/pages/timeline.tsx` | Added precision picker, signed thumbnails/viewer and playable voice. |
| `artifacts/web/src/pages/vault.tsx` | Changed misleading upload-progress wording to “Uploading.” |
| `artifacts/web/src/pages/workouts.tsx` | Used local dates and preserved future-day planning. |
| `artifacts/web/vite.config.ts` | Read only mobile product version into the web build constant. |

### Shared API, dependency lock and report

| File | Change |
| --- | --- |
| `lib/api-client-react/src/custom-fetch.ts` | Resolved timezone anew for every request. |
| `lib/api-client-react/src/local-calendar.ts` | Added shared local-day/datetime parsing, formatting and calendar arithmetic. |
| `lib/api-client-react/src/index.ts` | Exported shared calendar helpers. |
| `lib/api-client-react/src/generated/api.ts` | Regenerated mood PATCH client and hook. |
| `lib/api-client-react/src/generated/api.schemas.ts` | Regenerated mood/media reference and signed-response types. |
| `lib/api-spec/openapi.yaml` | Declared mood PATCH, signed message/Legacy fields and media reference types. |
| `lib/api-zod/src/generated/api.ts` | Regenerated matching validators. |
| `pnpm-lock.yaml` | Recorded the SDK-compatible native date-picker dependency. |
| `docs/phase3b-report.md` | Recorded decisions, coverage, verification and this complete file inventory. |

### Project notes

| File | Change |
| --- | --- |
| `.agents/memory/MEMORY.md` | Indexed the durable native-testing lesson. |
| `.agents/memory/native-test-boundaries.md` | Recorded real-provider startup testing and current native test-query constraints. |
