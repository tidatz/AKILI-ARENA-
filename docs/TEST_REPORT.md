# Verification — 2026-12-29 (EAT)
- **Backend:** Node 24, thirteen automated tests passed. They cover server-controlled match start, independent sessions for the three modes, wallet/rewards, repeated daily rewards, cosmetic ownership, interruption refunds, authenticated HTTP/SSE, admin one-time bootstrap and access control, email login, disabled payment initiation, mocked Abliner request signing and webhook tamper/freshness rejection, admin league scheduling and event joining, exact-once verified payment credit, and failure-closed startup without a real persistent volume.
- **Unity Cloud Android build #1:** Success, Unity 6000.0.85f2, debug/development ARM64 APK, 27.05 MiB. Build usage reported 9m30s. ZIP integrity and expected Android payload (manifest, DEX, Unity/IL2CPP ARM64 binaries) checked. SHA-256: d48e247730d32f038b8c7e184329539a047ebfc9a4ede4b497ebf8f1f2f70d09.
- **Not verified:** Android installation/runtime on physical devices, live cloud API connectivity, production art, security/load testing and backups, real Abliner payments, production Android signing, iOS compilation/distribution. Dockerfile and actual cloud volume startup still require validation in the host environment.

## Alpha.2 code verification
- 18/18 automated backend tests pass (Node 24). New coverage: wrong/duplicate input request IDs, no reward or LP for inactive racers, password change revokes all previous sessions including SSE, moderation access control and audit, and email-bound single-use invitations.
- Alpha.2 requires a new Unity build: the alpha.1 APK cannot send the new room-bound input protocol. New C# art and UI are not yet verified by a Unity compile or device play test.
- Invite-only alpha onboarding protects QA registration from unauthenticated mass signups, but is **not** email ownership verification or a public-registration/recovery system.

## Alpha.3 candidate verification (2026-12-29 EAT)
- 25/25 automated backend tests pass, including genuine email challenge flow through mocked delivery, no account/coins before successful verification, reusable-email protections, offline code rotation/redeem, account deletion, payment-record review queue, no-wallet-impact institutional events, and fixed email provider endpoint.
- Actual external email delivery, live payments, the production cloud database and physical device behavior have not been tested.
- Original car shell authored in Blender 4.3 and exported to FBX. The Blender preview is an art authoring check, not a Unity gameplay screenshot. Unity import/orientation/material and performance still need device checks. Athletes and venues remain procedural, not photorealistic.
- The native client includes English/Swahili UI controls, verified signup, account centre, recovery-code generation/deletion and paged league standings. Unity compilation of alpha.3 is pending.

## Storage recovery
26/26 backend tests passed locally, including recovery to a fresh SQLite file. Live Railway volume persistence remains unverified. Unity Android QA build 2 succeeded. Build 3 was requested for the newer client.
