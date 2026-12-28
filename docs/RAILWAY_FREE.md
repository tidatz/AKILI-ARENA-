# Railway free-tier closed alpha
This is a constrained QA deployment, not an unlimited 24/7 production guarantee.
Railway free-plan documentation: https://docs.railway.com/reference/pricing/plans
Verify the displayed allowance and plan before creating resources; do not activate paid services on the owner's behalf. Free capacity, server sleeping, trial expiration and quota exhaustion can interrupt play. A single instance is mandatory for the current in-memory matches.

## Provision
1. Connect the owner's Railway account to GitHub, authorize only the AKILI ARENA repository if possible. Start on the Free or eligible free trial plan, without upgrading or adding a payment card.
2. Create a project and one service from `tidatz/AKILI-ARENA-`, branch `main`, service root directory `/backend`. Use the included Dockerfile. Keep one replica.
3. Attach a persistent volume at precisely `/data` (verify quota; free volume is limited). Railway provides `RAILWAY_VOLUME_MOUNT_PATH` automatically. A missing real mount causes startup to fail instead of storing wallets on an ephemeral disk.
4. Set the following environment variables in Railway Variables, not Git:
   - `ARENA_DB=/data/arena/arena.sqlite`
   - `ARENA_REQUIRE_PERSISTENT=1`
   - `ARENA_SECURE_COOKIE=1`
   - `ARENA_REGISTRATION_MODE=invite` (admin creates email-bound single-use invitations until verified onboarding is implemented).
   - `ARENA_MAX_PLAYERS=200` (closed-alpha registration cap, not a concurrency claim).
   - `ARENA_ADMIN_EMAIL`: the owner-approved email.
   - `ARENA_ADMIN_INVITE`: a privately generated random one-time code, minimum 32 characters.
   - `ABLINER_ENABLED=0` (no real payments).
   - Leave the Railway-provided PORT intact. If the platform overrides runtime UID and cannot create the volume subfolder, set `RAILWAY_RUN_UID=0` only for startup; the entrypoint drops to UID/GID 1000 before listening.
5. Deploy; configure a health check at `/api/health`. Generate the Railway HTTPS domain; set `ARENA_PUBLIC_ORIGIN` to that exact origin with no trailing slash, then redeploy. Do not expose SQLite or a database port.
6. Open the HTTPS root, complete first-time admin setup using the invite, and choose a new password. Then generate individual player invitations in the dashboard; share each code privately with the intended tester. A new invitation invalidates prior unused codes for that email. Remove the invite after successful setup. Do not share the invite or API secrets in chat or commit them to Git.
7. In Unity Cloud set `ARENA_API_URL` to this HTTPS origin. Pre-export method: `AkiliArena.Editor.ArenaBuild.PreExport`. Build a new Android QA APK (alpha.3; older build #1 does not support the match input protocol), and test at least four distinct players, all modes, league scheduling, session/wallet security, restart and persistence. Verify account and wallet survive a restart; interrupted matches should refund once. Check live CPU/RAM, volume and egress usage, latency, cold starts, and free-credit usage before expanding.
8. Keep payments disabled. Test account deletion, offline recovery and friendly league standings. The account centre is /account.html; /privacy.html is preliminary privacy information, not a final reviewed release policy. Verified registration may be activated only after configuring RESEND_API_KEY and ARENA_EMAIL_FROM with an approved sender and live testing. Do not publish to an app store until production gates in DEPLOYMENT.md have passed. Free-tier capacity and store costs must be assessed separately.

This startup code requires persistent storage even if Railway is configured incorrectly. Avoid mounting over `/app`. Protect the persistent DB, implement secure backups and restore drills before accepting production accounts.

## Recovery drill
Run as uid 1000 from /app with headroom for a second copy. Use a unique private target each time.
```
node recovery.mjs backup /data/arena/arena.sqlite /data/arena/snapshot-001.sqlite
node recovery.mjs restore /data/arena/snapshot-001.sqlite /data/arena/recovered-001.sqlite
```
Export encrypted backups to separate private storage and test retention. Same-volume snapshots alone cannot survive volume loss. Stop writes before recovery. Restore to a fresh private path only. Check owner, permissions and logs. Sessions, invitations, pending registrations and recovery codes are revoked. Reconcile newer ledger entries, deletions, suspensions and changed credentials before reopening. Preserve the previous database for rollback under the retention policy.
