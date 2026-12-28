# AKILI ARENA — Unity / live server

Original 3D cognitive sports game for Android and iOS by TIDA Academy.

**Current release stage: 1.0.0-alpha.3 candidate; Android QA build #1 (alpha.1) compiled successfully in Unity Cloud; build #2 (alpha.2) was submitted. Neither is a production-signed or store-ready release.** Backend integration tests pass. Alpha.2 adds original sculpted vehicle meshes, articulated athletes, a more secure input protocol, moderation, password changes and invite-only alpha onboarding. Art remains procedural, not the final photorealistic assets. Alpha.3 adds optional genuine email verification, one-use offline/email recovery, account management and no-fee friendly events, English/Swahili presentation and a locally rendered original Blender vehicle FBX. It requires a new QA build. No public backend, production payment traffic or iOS archive has been released. The Android APK still needs a live HTTPS endpoint and physical-device verification.

## Repository
- `Unity/`: Unity 6 LTS native C# client, touch UI, three 3D arenas, lobby/match/results, profile, leaderboard, scheduled league events, daily reward, cosmetic store.
- `backend/`: Node.js 24 + persistent SQLite, authoritative competitive simulation, email/password registration/login, wallet ledger, admin dashboard with league scheduling, payment adapter.
- `docs/DEPLOYMENT.md`: deployment and release gates.
- `docs/RAILWAY_FREE.md`: free-tier cloud deployment runbook.

### Modes
- Speed Racing: 4–8 real players; visual gates, boost and braking.
- Mind Boxing: 2 real players; attack/block/dodge/counter, rounds, health and stamina.
- Sprint Battle: 4–8 real players; rhythm, stamina and boost.
Server starts matches only above minimum population; no bots. It owns scoring and coin balances. AC Coins are internal and non-transferable, with no cash-out. The current defaults are 100 welcome coins, 10 entry coins, daily 20 coins, mode-dependent winner rewards and cosmetic-only store. These are balancing decisions, not monetization approval.

### Run backend
```sh
cd backend
npm test
node --env-file=.env server.mjs
```
Copy `.env.example` to ignored `.env` locally or enter settings in the cloud host's secret manager.
The admin dashboard is at the backend root. Put the approved administrator email in `ARENA_ADMIN_EMAIL` on the server and generate a random one-time `ARENA_ADMIN_INVITE` of at least 32 characters, never in Git. The admin chooses their own password on first sign-up. Admins can issue email-bound, single-use player invitations (valid seven days), suspend or restore players, and inspect the audit log. All users can rotate passwords; previous sessions are revoked. Docker defaults to invite-only registration until verified onboarding is implemented. The configured email cannot register as an ordinary player. After setup remove the invite. Offline recovery works without an email service. Verified email signup and email recovery require a configured transactional provider with approved sender, and live delivery verification. The account centre is at /account.html, with privacy information at /privacy.html. No-payment accounts can be deleted; payment-record accounts are restricted and queued for review.

### Payments
Abliner Mobile Money adapter is server-only, off by default; no real payment API call has been made. See docs for compliance, idempotency and signed webhook requirements. Do not enable external coin payment in Play/App Store distributions unless applicable store terms explicitly permit it. Android/iOS store billing and receipt verification are not implemented in this alpha.

### Unity Cloud
Unity project subfolder `Unity`; scene `Assets/Scenes/Arena.unity`; version `6000.0.85f2` (use available supported compatible Unity 6 LTS if necessary, with revalidation). Native app needs a reachable HTTPS backend URL. Build settings can call `AkiliArena.Editor.ArenaBuild.PreExport` as a pre-export method. Do not publish a release until cloud compilation, physical-device multiplayer, security, performance, payments policy and signing checks pass.
