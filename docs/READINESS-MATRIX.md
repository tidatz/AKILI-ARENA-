# AKILI ARENA — traceability: audit 45 items, waves 1–2
QA #7 parent f1a1b45e041d2b1003d44589a6d544bdabaf528c. RC5 source candidate, not released.
Statuses: **LOCAL** = scoped fix covered by local automated regression only; **CANDIDATE** = source change, full verification pending; **OPEN** = unresolved; **GATE** = external/device/owner verification required. None means production acceptance.
All 45 outstanding items from the owner's December 29 audit are tracked. Preserve no real cash-out, no music, no paid spend without consent, no merge or release without approval. Payment and arcade-v2 features stay off by default.

| # | Audit requirement | Current evidence/status |
|---|---|---|
| 01 | New online racing | CANDIDATE: versioned 840 m authoritative control model, segregated lobbies, sequenced commands, TTL, two tracks, native rendering adaptation; local API/model tests. Four real-duration local HTTP clients all finished 840 m with 9/9 gates each, 4 ledger charges and balanced accounts. Feature off until actual Unity + staging multiplayer. Legacy event path unchanged. |
| 02 | Boxing rule parity | OPEN: shared combat rules/score/timing. |
| 03 | Sprint rhythm parity and variety | OPEN. |
| 04 | Rigged athlete models | CANDIDATE: actual 53-bone skinned clothed athlete FBX, Blender reimport + deformation test PASS, 7,896 vertices / 15,567 triangles all six meshes. Boxing and Sprint proof stills visually inspected; Unity import, runtime and player-device QA pending. |
| 05 | Boxing animation and feedback | CANDIDATE: source guard, alternating punches, dodge/block/hit reactions, closer camera, gloves and bare-hand variants; Blender guard pose proof. Actual Unity animation/match/device verification open. |
| 06 | Sprint animation and feedback | CANDIDATE: speed-driven skinned stride, torso/hip/knee/arm motion, closer camera and sprint start blocks; Blender sprint pose proof. Actual runtime cadence and foot contact/device feedback pending. |
| 07 | Environments and art variety | CANDIDATE: original athlete outfit/gear, closer ring and track cameras and start blocks; venue variety and actual rendered environments still open. |
| 08 | Physics/handling | CANDIDATE: server arcade model mirrors main offline dynamics; not full rigidbody/traction physics or device proof. |
| 09 | Game menu presentation | OPEN. |
| 10 | Interactive tutorial | CANDIDATE: guide describes new racing vs legacy league controls; interactive tutorial absent. |
| 11 | Cosmetics ownership and preview | CANDIDATE: native owned/equipped indicators, disabled unavailable actions; asset preview and device QA pending. |
| 12 | Detailed match results | CANDIDATE: v2 results display correct gates and reward; detailed analytics still open. |
| 13 | Sound effects, haptics, mute | OPEN; no music requested. |
| 14 | Persistent settings | OPEN. |
| 15 | Complete bilingual UI | OPEN. |
| 16 | Physical performance/accessibility | GATE: no current physical Android or Unity editor. |
| 17 | Online input latency/ack | CANDIDATE: v2 control snapshots sequence/expiry and 100 ms send, 200 ms state polls; HTTP remains, legacy unchanged, no physical network timing. |
| 18 | Anti-cheat/collusion | CANDIDATE: reject forged movement, old sequence, stale controls, one server wallet; full anti-bot/collusion review remains open. |
| 19 | Boxing fairness | LOCAL: no score => no ranked reward or points; actual scored defense remains eligible. Two tests. No production change. |
| 20 | Matchmaking and private rooms | OPEN. |
| 21 | Queue expiry feedback | OPEN. |
| 22 | Resume/restart/multiserver | OPEN; existing refund tests pass. |
| 23 | Economy balancing | GATE: approved economy rules/caps & anti-farming simulation; no change to prizes/fees this wave other than score eligibility. |
| 24 | Daily reset clarity | LOCAL for API UTC reset metadata, tested rollover; native shows local next reset when claimed, compile/device pending. |
| 25 | Leaderboards/seasons | OPEN. |
| 26 | League availability & management | CANDIDATE: dynamic native Join refresh and idempotent audited creation; server duplicate schedule regression passed; edit/cancel & actual native QA outstanding. |
| 27 | Verified email and recovery | CANDIDATE: web verification branch supported, server existing verified mode mock tests pass; production mailer remains off/unverified. |
| 28 | Invite/verified cross-channel signup | CANDIDATE: native optional invitation field, web invite and verification; browser/device runtime outstanding. |
| 29 | Secure durable sessions | OPEN. |
| 30 | Offline local logout | CANDIDATE: clear local token immediately, best-effort old-session revoke with honest status; native compile/device pending. |
| 31 | Deletion queue/status | LOCAL: deletion-review displayed distinctly; restore/suspend denied, financial record preserved. Final deletion decision and legal retention workflow still open. |
| 32 | Admin MFA/roles | OPEN; authorization freshly rechecked after async body for three admin operations. |
| 33 | Auth abuse controls | LOCAL: per-account login throttle and expiry regression; shared proxy and external load/security still open. |
| 34 | Audit/data pagination | OPEN. |
| 35 | Approved privacy/retention/support | GATE: owner-approved policy and designated contact required. |
| 36 | Provider verification | GATE: no actual payments; disabled local fixture. |
| 37 | Native store billing | GATE: separate authorized merchant and platform access, no cash-out. |
| 38 | Operations dashboard | CANDIDATE: distinguish deletion states, league duplication guard, audit; broader operations open. |
| 39 | Backup/restore & monitoring | GATE: existing local restore passes; production backup/restore unverified. |
| 40 | Live signed-in/physical/capacity tests | GATE: production not modified; local test suite and 4-client local HTTP race only. |
| 41 | Release/QA signing | GATE: source only, existing QA7 preserved; no new Unity build. |
| 42 | Versioning | CANDIDATE: RC5 version/build code10 in source; signing/upgrade compatibility untested. |
| 43 | Android/iOS store acceptance | GATE: device, publishing eligibility, current app policies/signing; no store actions. |
| 44 | Automated release/test gates | CANDIDATE: five added backend regression cases plus four arcade cases; browser acceptance harness written but cannot execute without installed Chromium. CI/physical gates remain. |
| 45 | Player-facing funnel | OPEN. |

Backend: run `cd backend && npm test`, 40/40 passed against the fetched exact tree. Four-client real-duration local race: `node backend/qa/arcade-four-clients.mjs` passed, all 4 reached 840 m with 9/9 gates, virtual rewards 30/15/5/0 and 4 ledger entry fees; 408 accepted inputs; wallet/ledger balanced. Not a production/device test. Browser QA: `node backend/qa/account-browser.mjs` with installed Playwright Chromium; no real provider; launch failed because browser binary absent, permitted official Playwright download received 403. Do not interpret harness creation as successful execution. Unity native source changes are not compiled or rendered in this environment. Previous QA #7 success does not apply to RC5. No merge, deployment, live signup, payment, data change, migration, paid upgrade or build performed. Wave 2: see [ATHLETE-REALISM-PASS.md](ATHLETE-REALISM-PASS.md) for pinned CC0 source, competitor benchmark, 53-bone imported FBX proof and 12 Unity C# syntax parses (not compilation). Backend rerun 40/40. User will test actual APK on phone; no phone result yet.
