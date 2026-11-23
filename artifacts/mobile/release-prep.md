# Next mobile release

## Build numbers

TestFlight already contains iOS build 41. The local iOS baseline is **41**.
Production uses local version sourcing and `autoIncrement: true`, so the next
production iOS build becomes **42**. This preparation targets iOS only.
Keep version 1.0.0 and both application identifiers unchanged.

The CLI updates local numbers during a production build. Commit those updates
afterward so another build does not reuse a number from an older checkout.
Check the latest EAS/store numbers again before starting a later release.

## Build preparation

- pnpm is pinned to 10.26.1 in the workspace and EAS production/preview profiles.
- The navigation cleanup, Today improvements and habit category/streak changes
  must be present in the checkout used for the new builds.
- Deploy and verify the updated API and additive habit-category database schema
  before releasing a mobile binary that points to the production API.
- Local mobile/API/web typechecks, mobile/API tests and iOS Hermes export passed
  for the cleanup. A signed-in device pass and a new native build are still needed.

## iOS build (not started by this preparation)

After confirming the release checkout and API, use the workspace's iOS publishing
flow when authorized. No build or submission was run during Phase 4.
See `../../docs/phase4-report.md` for capabilities, linking prerequisites, and
the remaining owner-only review checklist.

## Deferred platform credentials (not part of this release)

- Resolve the exposed signing key before producing/submitting the next release.
  The historical android_keystore.zip/android.p12 exposure is not repaired by
  ignoring those filenames or rebuilding.
- The submit profile references ./google-service-account.json, which is absent.
  Set up the Play submission credentials securely before automated submission.
  Never commit that file.

## Store media

The interface-only crops of the old screenshot mockups are not current screenshots.
Capture the new release interface without phone status indicators, at accepted
store dimensions. Do not include iPad screenshots while tablet support is off.
