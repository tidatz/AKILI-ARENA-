# Deployment and release checklist

## Backend requirements
Node.js 24+, HTTPS reverse proxy, persistent disk for SQLite, one long-running instance. The server's live rooms are in memory; multi-instance matchmaking and high-availability are not yet supported. Restart refunds active entry fees once, rather than trying to reconstruct active physics. Free services with ephemeral disks or serverless request lifetimes are not safe for this backend. Use a suitable persistent host; do not silently enable a paid plan. Add backups, restore drill, request telemetry, abuse protection, email verification/password reset, log hygiene and external security review before production.

1. Deploy backend Dockerfile with volume mounted at /data and set ARENA_DB=/data/arena/arena.sqlite. Configure HTTPS and ARENA_SECURE_COOKIE=1. The cloud entrypoint refuses to start without the required persistent mount; see RAILWAY_FREE.md.
2. On host set ARENA_ADMIN_EMAIL privately to the owner-approved email, and a high-entropy ARENA_ADMIN_INVITE (use a password manager or server-side generator). Do not use the email alone to confer administrator privileges.
3. At the backend URL, open the first-time setup, enter the configured email, invite, and new password. The invite is unusable after first admin exists. Delete it from host secrets after setup. The admin browser uses an HttpOnly, SameSite=Strict session cookie.
4. Verify admin dashboard, separate player accounts, wallet, lobby, all game modes, history and server restart behavior.
5. For Unity build set ARENA_API_URL to the public HTTPS backend URL (not a secret). Connect GitHub main and project subfolder Unity. Use the native scene, Unity 6 LTS version from ProjectVersion, Android ARM64/IL2CPP, landscape, package com.tidaacademy.akiliarena. Older build #1 lacks per-match input IDs; use alpha.2 or newer. Set pre-export method AkiliArena.Editor.ArenaBuild.PreExport if available. Editor script writes public Unity config only.
6. Build APK for internal installation first. Compile iOS with a valid Mac/Xcode Unity Cloud target, Apple signing provisioning, developer account and real device. Create Android signing key in a secure service; never commit signing passwords or keystores. Verify package name, target SDK and current platform requirements at release time.

## Abliner
Official guide: https://abliner.net/docs
- Configure ABLINER_API_KEY and ABLINER_WEBHOOK_SECRET exclusively in backend secret manager.
- Set ABLINER_CALLBACK_URL=https://<backend>/api/webhooks/abliner. Configure the same endpoint in provider dashboard.
- ABLINER_ENABLED defaults to 0. Only enable on permitted distribution channel after approval and documented store compliance review. No cash-out endpoint.
- Current adapter: TZS mobile collections, server-owned pack values, signed deposits, server-created per-account order IDs, stable provider idempotency, signed timestamp/raw-body callbacks, currency/amount/customer-reference/provider-ID matching, transactional coin credit once. No client receives an API key. Pending/unknown transactions reconcile by reference; do not send duplicate mobile pushes.
- Provider docs describe no sandbox. Tests use a mocked transport, not real money. Live minimum and business verification requirements must be checked before any approved test.
- Play and App Store digital currencies generally require their own in-app billing, exceptions vary. Implement store-native purchase/receipt verification before distribution through those shops. Do not route store users to alternative payment without eligibility.
- Never place real keys in public Git, Unity build variables, mobile client, logs or chat.

## Remaining production gates
- Unity Android QA compilation succeeded; verify actual rendering on physical devices. Alpha.2 uses original smooth procedural vehicle meshes and articulated athlete models/animation; final photorealistic models, materials, environments and device performance still require validation and additional art production.
- Improve live networking beyond state polling for latency-sensitive input; reconcile sequence/timing, handle reconnect and cross-device load tests; anti-bot/collusion protections, network failure and fair-play audit.
- Secure verified player registration, recovery, privacy/deletion, moderated usernames, age policy and data retention.
- Confirm economy and pricing, leagues season scheduling and tournament management with owner; current LP ranks are implemented, league windows and event standings are implemented; elimination brackets and full season operations are not.
- Implement native IAP, payment UI on allowed channels, refund/reconciliation operations, and full accounting.
- Admin dashboard shows operational metrics, player rankings and payment orders, supports league event scheduling, invitation generation, audited suspension/restoration and password rotation. Full tournament operations, privacy/deletion process and email verification/recovery remain release gates.
- Physical device QA on Android/iPhone; release signing and distribution approvals.

No build is certified as production-ready until every release gate is complete.
