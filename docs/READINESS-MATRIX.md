# AKILI ARENA — traceability: audit 45 items, waves 1–10
QA #7 parent f1a1b45e041d2b1003d44589a6d544bdabaf528c. RC5 source candidate, not released.
Statuses: **LOCAL** = scoped fix covered by local automated regression only; **CANDIDATE** = source change, full verification pending; **OPEN** = unresolved; **GATE** = external/device/owner verification required. None means production acceptance.
All 45 outstanding items from the owner's December 29 audit are tracked. Preserve no real cash-out, no music, no paid spend without consent, no merge or release without approval. Payment and arcade-v2 features stay off by default.

| # | Audit requirement | Current evidence/status |
|---|---|---|
| 01 | New online racing | CANDIDATE: versioned 840 m authoritative control model, segregated lobbies, sequenced commands, TTL, two tracks, native rendering adaptation; local API/model tests. Four real-duration local HTTP clients all finished 840 m with 9/9 gates each, 4 ledger charges and balanced accounts. Feature off until actual Unity + staging multiplayer. Legacy event path unchanged. |
| 02 | Boxing rule parity | LOCAL: offline 45s fights, 10s rest, 170s cap, server damage/score/focus/stamina/counter semantics, eligibility and draw ordering. Portable C# harness verified new scoped cases; full online/Unity timing unresolved. |
| 03 | Sprint rhythm parity and variety | LOCAL: offline 8-step pattern, 200m / 70s cap, correct/wrong stamina, cooldown, focus and eligibility; C# tests. Native upcoming three-step preview candidate. Actual touch/network parity pending. |
| 04 | Rigged athlete models | CANDIDATE: actual 53-bone skinned clothed athlete FBX, Blender reimport + deformation test PASS, 7,896 vertices / 15,567 triangles all six meshes. Boxing and Sprint proof stills visually inspected; Unity import, runtime and player-device QA pending. |
| 05 | Boxing animation and feedback | CANDIDATE: source guard, alternating punches, dodge/block/hit reactions, closer camera, gloves and bare-hand variants; Blender guard pose proof. Actual Unity animation/match/device verification open. |
| 06 | Sprint animation and feedback | CANDIDATE: speed-driven skinned stride, torso/hip/knee/arm motion, closer camera and sprint start blocks; Blender sprint pose proof. Actual runtime cadence and foot contact/device feedback pending. |
| 07 | Environments and art variety | CANDIDATE: original athlete outfit/gear, closer ring and track cameras and start blocks; venue variety and actual rendered environments still open. |
| 08 | Physics/handling | CANDIDATE: server arcade model mirrors main offline dynamics; not full rigidbody/traction physics or device proof. |
| 09 | Game menu presentation | CANDIDATE: sport-specific training setup with artwork and concise guide, dedicated device settings; actual Unity screens not verified. |
| 10 | Interactive tutorial | CANDIDATE: guide describes new racing vs legacy league controls; Boxing/Sprint now have dedicated training setup and guided practice, locked invalid controls and upcoming rhythm sequence; context-sensitive practice prompts advance from observed punches/strides to defense/focus/boost; no full scripted tutorial or physical QA yet. |
| 11 | Cosmetics ownership and preview | CANDIDATE: native owned/equipped indicators, disabled unavailable actions; asset preview and device QA pending. |
| 12 | Detailed match results | CANDIDATE: v2 results display correct gates and reward; offline Boxing HP/points and Sprint distance/correct/misses/DNF added; detailed online analytics still open. |
| 13 | Sound effects, haptics, mute | CANDIDATE: existing original racing non-music effects and new persisted global mute; original short boxing/sprint noise transients follow confirmed snapshot changes; duplicate/stale suppressions and waveform bounds tested in portable harness; optional default-off haptics with 1.2s throttle. Actual audio/vibration on Android still open. |
| 14 | Persistent settings | CANDIDATE: local language, sound mute, target FPS, gas mode, track, difficulty; device restart test pending. |
| 15 | Complete bilingual UI | CANDIDATE: common native access, invite/verification, connection and match/lobby errors use controlled SW/EN copy; localized sport readout and ranking navigation, free practice/availability and help paths. Full web bilingual coverage and phone layout/translation review still open. |
| 16 | Physical performance/accessibility | GATE: no current physical Android or Unity editor. |
| 17 | Online input latency/ack | CANDIDATE: v2 control snapshots sequence/expiry and 100 ms send, 200 ms state polls; HTTP remains, legacy unchanged, no physical network timing. |
| 18 | Anti-cheat/collusion | CANDIDATE: reject forged movement, old sequence, stale controls, one server wallet; full anti-bot/collusion review remains open. |
| 19 | Boxing fairness | LOCAL: no score => no ranked reward or points; actual scored defense remains eligible. Two tests. No production change. |
| 20 | Matchmaking and private rooms | CANDIDATE: default-off non-economic friendly private create/join, scoped 128-bit invite, expiry and host departure, no public mixing, rate limits, owner-only pre-match code and native UI candidate. Four local HTTP cases; native compile/device and production gate pending. |
| 21 | Queue expiry feedback | CANDIDATE: existing 20-second idle expiry, closed league and admission-failure reason provided only to affected player; countdown resets below minimum; 3 synthetic HTTP regressions and native bilingual notice. Active inactivity regression also checks HTTP 409 after expiry and exactly two entry charges. Actual Android network interruption remains unverified. |
| 22 | Resume/restart/multiserver | CANDIDATE: reconnect within idle window retains same queue; after expiry rejoin without previous countdown or fee. Native fallback for vanished queue and 25-second active-forfeit boundary enforced before refresh; restart notices/refund cross-instance architecture still open. |
| 23 | Economy balancing | GATE: approved economy rules/caps & anti-farming simulation; no change to prizes/fees this wave other than score eligibility. |
| 24 | Daily reset clarity | LOCAL for API UTC reset metadata, tested rollover; native shows local next reset when claimed, compile/device pending. |
| 25 | Leaderboards/seasons | CANDIDATE: default-off confirmed current UTC-month LP projection, no economy or reset changes, shared ties and native view. Five local HTTP tests; full Unity/staging, historical finalization and season business rules remain open. |
| 26 | League availability & management | CANDIDATE: dynamic native Join refresh and idempotent audited creation; server duplicate schedule regression passed; edit/cancel & actual native QA outstanding. |
| 27 | Verified email and recovery | CANDIDATE: web verification branch supported, server existing verified mode mock tests pass; production mailer remains off/unverified. |
| 28 | Invite/verified cross-channel signup | CANDIDATE: native optional invitation field, web invite and verification; browser/device runtime outstanding. |
| 29 | Secure durable sessions | CANDIDATE: native local request session/snapshot leases suppress stale callbacks and pre-mutation polls; pause/resume invalidates old state poll; freshness gates online controls. Server rotation tests retained. No insecure persisted bearer token; secure durable device storage and actual Android resume tests still open. |
| 30 | Offline local logout | CANDIDATE: clear local token immediately, best-effort old-session revoke with honest status; native compile/device pending. |
| 31 | Deletion queue/status | LOCAL: deletion-review displayed distinctly; restore/suspend denied, financial record preserved. Final deletion decision and legal retention workflow still open. |
| 32 | Admin MFA/roles | OPEN: existing admin role and authorization rechecks preserved; proposed least-privilege matrix, enrollment/recovery and test gates documented in ADMIN-ACCESS-PLAN.md. No MFA or role change without owner-approved staging. |
| 33 | Auth abuse controls | LOCAL: per-account login throttle and expiry regression; shared proxy and external load/security still open. |
| 34 | Audit/data pagination | LOCAL: integrated API bounded pagination on six admin panels, stable ID tie-breaks, access denial, read-only assertions and DOM-controller older-record navigation + auth-expiry cleanup. Real browser/staging pending; live offset pages may shift under concurrent writes. |
| 35 | Approved privacy/retention/support | GATE: owner-approved policy and designated contact required. |
| 36 | Provider verification | GATE: no actual payments; disabled local fixture. |
| 37 | Native store billing | GATE: separate authorized merchant and platform access, no cash-out. |
| 38 | Operations dashboard | CANDIDATE: distinguish deletion states, league duplication guard, audit; integrated main helpdesk/operations retained, all six admin lists paginated with local API/view tests. Broader alert/on-call/runtime operations open. |
| 39 | Backup/restore & monitoring | GATE: integrated RC6 main verified recovery rotation and isolated restore tests pass; RC7 aggregate operational counters integrated into isolated candidate with pagination, retention and auth-expiry tests; not production-verified. Actual production backup/restore and monitoring unverified. |
| 40 | Live signed-in/physical/capacity tests | GATE: production not modified; local test suite and 4-client local HTTP race only. |
| 41 | Release/QA signing | GATE: QA7 preserved; approved free QA8 succeeded for prior revision 8bc1331; APK archive integrity and hash verified, no physical play test. Waves 3–5 not included; integrated Unity compile/signing/upgrade test pending. |
| 42 | Versioning | CANDIDATE: RC5 version/build code10 in source; signing/upgrade compatibility untested. |
| 43 | Android/iOS store acceptance | GATE: device, publishing eligibility, current app policies/signing; no store actions. |
| 44 | Automated release/test gates | CANDIDATE: repeatable offline pinned-commit evidence gate (synthetic HTTP tests, model compiler, static C# syntax, full four-client race, optional APK integrity) with sanitized subprocess environment. Browser harness still unexecuted (no installed Chromium); Unity compile, signing, physical, CI and production gates remain. |
| 45 | Player-facing funnel | CANDIDATE: clear first-launch free offline primary CTA, truthful online feature flag (disabled racing offers practice instead of promising paid match), sign-in/recovery/help links and same-account reminder. Local HTTP/DOM controller checks; actual Android/browser and full launch analytics unverified. |

Backend: run `cd backend && npm test`, 40/40 passed against the fetched exact tree. Four-client real-duration local race: `node backend/qa/arcade-four-clients.mjs` passed, all 4 reached 840 m with 9/9 gates, virtual rewards 30/15/5/0 and 4 ledger entry fees; 408 accepted inputs; wallet/ledger balanced. Not a production/device test. Browser QA: `node backend/qa/account-browser.mjs` with installed Playwright Chromium; no real provider; launch failed because browser binary absent, permitted official Playwright download received 403. Do not interpret harness creation as successful execution. Unity native source changes are not compiled or rendered in this environment. Previous QA #7 success does not apply to RC5. No merge, deployment, live signup, payment, data change, migration, paid upgrade or build performed. Wave 2: see [ATHLETE-REALISM-PASS.md](ATHLETE-REALISM-PASS.md) for pinned CC0 source, competitor benchmark, 53-bone imported FBX proof and 12 Unity C# syntax parses (not compilation). Backend rerun 40/40. User will test actual APK on phone; no phone result yet.

Wave 3: 56/56 executable portable C# model checks (official .NET SDK 8.0.428 verified SHA-512; Unity resource lookup stub only), 40/40 backend Node tests on isolated candidate, 14 C# syntax parses (not Unity compilation). Main concurrently advanced to b49d7d6a1a721ea51aabcb0db83ed49c321948a5, 45/45 local Node tests of that separate main tree; explicit-base merge-tree found overlapping package, account HTML/JS, server and release test changes. Main has separate help/operations/recovery changes; no merged validation or production readiness claim. No backend changes in wave 3; main untouched. See [PRACTICE-PARITY-PASS.md](PRACTICE-PARITY-PASS.md).

Wave 4: see [INTEGRATION-PASS.md](INTEGRATION-PASS.md). Isolated integration preserves both RC6 main and wave 3 feature source, 56/56 Node tests, 56/56 portable model checks. No main merge, deployment, live database or release.

Wave 5: see [SPORT-FEEDBACK-PASS.md](SPORT-FEEDBACK-PASS.md). 59/59 Node regressions and 76/76 executable portable C# checks; 16 C# syntax parses. No new Unity build or actual Android test.

Wave 6: see [PLAYER-ACCESS-PASS.md](PLAYER-ACCESS-PASS.md). 62/62 local Node regressions, 88/88 portable C# checks, 17 source syntax parses. No new Unity compile or production deployment.

Wave 7: [LOCAL-RELEASE-GATE.md](LOCAL-RELEASE-GATE.md) records the repeatable gate and separate RC7 main reconciliation hold. No hosted CI or new build triggered by wave 7.

Wave 8: [RC7-INTEGRATION-PASS.md](RC7-INTEGRATION-PASS.md). Preserves RC7 operational diagnostics and all prior integrated features; no deployment or APK rebuild.

Wave 9: [PRIVATE-ROOMS-PASS.md](PRIVATE-ROOMS-PASS.md), default-off friendly no-economy candidate. No new Unity build or release.

Wave 10: [MONTHLY-RANKS-PASS.md](MONTHLY-RANKS-PASS.md) and [ADMIN-ACCESS-PLAN.md](ADMIN-ACCESS-PLAN.md). New monthly standings are disabled; admin MFA/roles remain an owner gate. No new build, deployment or production data change.
