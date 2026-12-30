# Admin authentication/roles — owner decision gate, not implemented

Current isolated RC7 code has one admin role, password and 8-hour session, initial one-use bootstrap guarded by environment invite, password rotation revokes sessions and offline recovery can reset credentials. Existing `adminOnly` checks role on protected routes; asynchronous mutations recheck after body parsing. Neither MFA nor granular roles exists. A player cannot be silently promoted or used as a recovery approver. This plan does not alter login, cookies, recovery, credentials, migrations, roles or production.

## Proposed target policy
| Capability | Owner | Security admin | Operations | Support | Finance read-only | Auditor |
|---|---|---|---|---|---|---|
| Approve role assignments, emergency recovery | Yes | Propose only | No | No | No | No |
| Operational aggregate health / metrics | Yes | Yes | Yes | No | No | Yes |
| List/create league events | Yes | No | Yes | No | No | No |
| Player moderation | Yes | Yes | Yes, scoped | No | No | No |
| Player invitations | Yes | Yes | No | No | No | No |
| Support queue / resolve ticket | Yes | No | No | Yes, minimum necessary data | No | No |
| Orders/reconciliation metadata, never payouts | Yes | No | No | Scoped ticket ref only | Yes | Redacted only |
| Deletion review | Yes | Yes, queue only | No | No | No | Redacted only |
| Audit events | Yes | Redacted security scope | No | No | No | Read-only redacted |

This is a proposal, not an approved role hierarchy. Default deny every route/action absent explicit grant. Existing /api/admin/setup stays bootstrap-only until verified owner enrollment. No roles or client claims may be trusted from browser payloads. Server-side session record must bind actor, role/capability version, verified factor and freshness; rotate on MFA, role change, password reset and recovery. Recheck capability and session after asynchronous operations and immediately before transaction commit. Never give any role an unrequested withdrawal capability.

## Staged enrollment and recovery
1. Owner confirms designated accounts, independent recovery approver, permitted factor and secure HTTPS origin/RP ID. Prefer passkey/security key via vetted WebAuthn library and written threat-model review. No custom cryptography or storage of private key/secret in Git; no enrollment by Dot. A second independently stored factor and emergency recovery pathway must exist before enforcement.
2. Isolated staging on fictional identities: short-lived single-use challenge securely bound to account, action, RP ID/origin, session and expiry. Verify user presence/user verification as required. Audit successful and failed enrollment/revocation without factor codes or raw sensitive identifiers. No cookie/token until full MFA passes.
3. Server-held permission mapping and versioned authorization; default-deny role grants, separate finance read-only from state-changing operations. Require fresh MFA for privileged role/recovery changes and sensitive actions; require verified owner approval and explicit audit of grant/revoke. Prevent last trusted owner lockout. No paid service implied.
4. Recovery must not bypass MFA via existing password-only/offline code route: separate owner-approved recovery ceremony, single-use hashed code, throttling, revocation of all prior sessions and compromised factors, independently verified notification, no release until backup/recovery rehearsed. No password, factor seed, recovery code or OTP supplied in chat.
5. Owner-approved rollout with backup/rollback and confirmed second recovery factor. STAGING before any production changes; no actual role changes, MFA enrollment or migration without explicit approval.

## Acceptance scenarios before rollout
- Every protected route: unauthenticated, player, suspended/review, role lacking grant, expired/previously rotated session -> denied; valid scoped actor + fresh factor -> allowed. Support cannot query global orders; finance cannot modify money, support or user state; auditor cannot modify or export unredacted sensitive records.
- Challenge replay, wrong origin/RP ID/account/session/action, expired challenge, failed factor, revoked factor; no partial admin session or secret logging.
- Role revoke during asynchronous body read/operation prevents commit; password reset/recovery revokes sessions without downgrading factor; concurrency/duplicate request is safe.
- Last owner removal rejected; real independent recovery rehearsed by owner, not bypassed by a shared password. Backup restore retains factor/role bindings and rejects stale token. Test staged rollback without weakening active protection.
- Validate audit redaction/retention, privileged UI, owner-approved role mapping, alerting, actual device passkey recovery and production signed-in smoke. Until pass, #32 stays OPEN/owner-gated; no claim of implemented MFA.
