# V28.0 development candidate — not released
This is a source milestone on dev/v21.1-shared, not an App Store build number or a production release. The existing 15.0/20.0 package/native metadata remains unchanged until a separately verified release.
- V25.2: clear food query, point to missing nutrition and portion fields before saving, preserve measured zero, clarify photo recovery.
- V25.3–25.4: pin workout favorites, show recent-workout read failure, preserve the compact design and 44px actions.
- V26: bounded account reads and regression tests; no claim of measured performance or completed end-to-end tests.
- V27: synchronize native's stronger preview membership reader, plan comparison, and account ownership checks to web; clarify that Google/Apple sign-in does not necessarily merge existing accounts.
- V28: refreshed shared source hash manifest and regression suite. All payment and identity-linking gates remain disabled.
## Release blockers
Run node ci/check_shared_candidate.mjs and node --test tests/test-v28-candidate.mjs plus existing tests. Build web previews; manually test on iPhone including keyboard, nutrition charts, favorites, draft recovery, account switching, Google cancellation and verified email linking. Staging Google provider needs actual Google Cloud OAuth client and Supabase provider/redirect configuration; real Google and Apple authorization, AI accuracy/latency, HealthKit, signed iOS builds, privacy policy/account deletion, subscription verification and App Store review remain unverified. Do not promote or enable billing on this evidence alone.
