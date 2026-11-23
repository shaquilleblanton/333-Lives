# Phase 3D: mobile review fixes

Status: implemented locally; not published and no EAS/native build run. The one new dependency, SDK-compatible `expo-application`, requires the **next native build** before the native-version row can use it on a store-installed binary.

## Decisions and fixes

- Habit check-in, undo and mood mutations use `mutateAsync` with independent `try/catch/finally` cleanup and query refresh for each habit, avoiding TanStack's latest-per-call callback trap. Haptic errors cannot prevent the action.
- Date/time picker drafts and committed values are clamped to the allowed minimum/maximum on opening and choosing. Future Message forms keep text after failed saves, reset only after success, and scroll with the keyboard; the Tasks sheet does likewise. The Future Message unlock differentiates incorrect passcodes (server 401 with a submitted passcode) from connectivity and other failures.
- Signed audio and What's Good audio seek to zero when a recording is finished. Audio-mode errors are caught without preventing playback. The Vault uploading label no longer claims encryption during transfer.
- Email-code sign-up can resend with a visible error or reset to a different email. Unfinished verification explains the next step. The under-age selection can be reversed; its control has a 44-point target. Google sign-in awaits session activation.
- Tasks, Calendar, Future Messages, What's Good and Memories controls received accessible names/roles/states and touch-target improvements. Event-day cells announce their full dates. The Future/Tasks/Letter modals close via Android's back request; modal headers use safe-area top insets. Existing letters require an actual selected date for “On a date,” and selecting manual clears the date on both new and edited letters. Today warns when a local midnight change clears unsaved intention drafts.
- Profile tour replay reports local-storage failure. The version row prefers the installed binary's `nativeApplicationVersion` and `nativeBuildVersion`, with the Expo configuration as a web/dev fallback.

## Checks

Full workspace typecheck passed. API suite: 302/302 tests passed (20 files). Web suite: 81/81 passed (7 files). Mobile suite: **256/256 passed (35 suites)**. New and updated mobile regression tests cover two rapid habit mutations resolving in reverse order, picker clamping, a failed then successful Future Message save, finished audio replay, sign-up resend/reset and age-choice reversal, plus version formatting. No native build was run; actual native UI still needs device validation in the next authorized build.
