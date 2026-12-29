# AKILI ARENA 1.0 • release review

Status: NO-GO. The earlier Android sign-in report remains open pending reproduction and retest.
Use a private evidence directory outside this public repository. Copy template.json there.
Set build and commit to the exact candidate and provide separate redacted records for each control.
Each record needs the same build and commit, environment, test date, reviewer, observed result,
relative file name, SHA-256 digest and PASS. List all unresolved critical findings.
Only the incident owner may close a finding after its retest. Never include credentials, user
records, phone numbers, signing keys, recovery codes or live payment payloads.

Run from the repo root with Node 24:
```sh
node --test qa/v1/gate.test.mjs
node qa/v1/gate.mjs /private/path/manifest.json
```
Exit 1 blocks the release decision. Exit 0 means ready for independent human review only.
The script checks completeness and local file integrity. It cannot verify the truth of a test,
confirm a reviewer's identity, or stop someone manually publishing outside this process.
No publication or Unity build is invoked. Do not re-use evidence from another build.

- Devices: fresh install, upgrade, guest practice, registration, login, account recovery,
  icon drills, each game, rematch, background and restore, cellular loss, device-to-device
  score agreement. Record model, OS, build, network, crash record and frame times.
- Staging: isolated provider and DB. Exercise ranks, lobbies, duplicate events, AC ledger,
  moderation, support ticket ownership, alerts, agreed peak load and rollback.
- Production: check the exact origin and signing identity. For payments use only an explicitly
  authorized test transaction. Reconcile order ID with provider receipt, one ledger entry,
  user balance and admin status. Never re-submit a payment with an unresolved order.
- Rehearse restore on a fresh isolated filesystem. Never overwrite production.
- No publishing until independent channel approval and zero unresolved critical issues.
