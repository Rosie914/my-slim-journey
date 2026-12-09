# V25.0 candidate source gate (development, not released)
The V21.1–V24 source increments are staged on dev/v21.1-shared in both repositories. No production DB writes, signing, billing, submission, or automatic deployments are authorized by this snapshot.

## Verification
- Run `node ci/check_shared_candidate.mjs` in each repository; this verifies the nine changed shared source files against the same Git blob hashes.
- Run `node --test tests/test-v21-record-draft-guard.mjs tests/test-v21-record-operation-guard.mjs tests/test-v22-web-oauth.mjs tests/test-v23-quick-copy-portion.mjs tests/test-v24-ai-errors.mjs`.
- Native: run manual Codemagic web compile check and iOS unsigned compile. Google QA simulator workflow is isolated and refuses to compile without provider readiness. Do not trigger paid jobs without authorization.
- Check mobile UI on iPhone: date navigation, charts, copy meals in all meal types and portions, planned/eaten toggle, restore, offline draft, duration wheel, Apple Health refresh, login cancellation.
- Verify real AI latency, response quality, quota and consent using staging only. Native preview disables AI/HealthKit cloud uploads and payment.

## Google sign-in — required external staging configuration
1. Google Cloud Console: dedicated Web application OAuth client and consent/test-user setup. Authorized redirect URI: https://fgnsogxpljsgyjwvkysb.supabase.co/auth/v1/callback
2. Staging Supabase Authentication > Providers > Google: enable using the actual OAuth client ID and client secret in the dashboard only. Never commit a secret.
3. Staging Authentication > URL Configuration: allow exactly com.myslimjourney.preview://oauth/google (and only explicitly approved HTTPS QA origins if needed).
4. Execute `node ci/check_staging_google.mjs` in native repo. Provider enabled is not proof of a valid callback or successful sign-in.
5. Test Google sign-in/cancel/retry, existing verified-email account behavior, wrong-account isolation, logout and relaunch on actual device. Keep native production flags off until verified.
6. App Store: Apple sign-in or another qualifying equivalent login option under guideline 4.8, account deletion, privacy disclosure and health data rules, StoreKit if charging, signed builds and review account all require separate verification.

## Release status
Candidate source only. Do not change version/lockfile, production deployment, OAuth allowlists, payment flags, or releaseApproved until corresponding evidence is reviewed.
