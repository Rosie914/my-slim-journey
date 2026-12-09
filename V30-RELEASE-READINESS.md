# V30.0 source candidate (not a production release)
- V28.2: swipe axis lock, touch identifier, subsequent intentional tap and modal protection.
- V28.3: manual/label meal entry moves to the relevant field and clears consumed search text.
- V28.4: bounded reads in workout/weight/meal history and Coach trend; no performance claims without measurement.
- V29: reject incomplete AI plan shape, verify current account/week before generation and save, and require matching returned row to report save success. Preserve prior displayed plan when generation or save confirmation fails. No change to nutrition targets or AI model. Actual backend response compatibility still needs staging validation.
- V30: selected shared-source snapshot and tests; no production promotion, billing, provider enablement, native version increment or submission.
## Required validation before release
Run node ci/check_shared_candidate.mjs, node --test tests/test-v30-candidate.mjs and all earlier regressions; verify Vercel previews, native unsigned and signed builds, actual iPhone swipes and keyboard, AI plan response and saved history on staging, queue recovery with offline/online and account switches, Apple Health, Google/Apple provider configuration and successful sign-in, privacy/account deletion and subscription/store review. Do not activate payments or identity linking before verification.
