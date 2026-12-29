# AKILI ARENA | RC3 | 29 December 2026

Android source 65f3eda. Railway service d6f1ee5. This is a candidate for device testing.

- Player registration is open without invitations. The admin email is reserved. Browser accounts can generate a private recovery code. Current signup does not verify control of the email address.
- The Railway check on deployment 330fe39e-9454-459e-8117-e2ba13f9a647 registered and logged in a disposable player, read 100 AC, confirmed checkout off and admin metrics denied, then deleted the test account. The browser check switched between signup and login.
- With Node 24 run `npm --prefix backend test` (27 passing at this revision). Run `node backend/qa/three-rooms.mjs` separately. This isolated test runs a local server, registers ten simulated users and plays three simultaneous matches without fast mode. The first run finished in 50 seconds and verified all ten balances. This gives no evidence for public capacity or device performance.
- Abliner remains disabled. Web checkout when enabled is designed for Tanzania mobile numbers. Confirm pricing, payment distribution eligibility, refund procedure, recovery and transaction reconciliation before enabling. Keep secrets in server variables. Never include secrets in Unity or this repo. No live charges were made.

## First device milestone

Record OS, device, network, version and timings, omitting personal data. At least nine of ten new testers should enter a lobby or practice in under two minutes. Complete five boxing matches on two phones and five each for sprint and racing on four phones. Check standings and all balances on each phone against server records. Record failures and retest fixes before advancing. Refer to INTERNATIONAL_RELEASE.md for remaining gates.
