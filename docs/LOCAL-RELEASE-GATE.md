# Wave 7 — reproducible local release evidence
The helper `qa/local-release-gate.py` runs from an existing clone and tests a **specific exact local Git commit**, using its archived source in temporary storage. It makes no deployments or hosted CI calls, downloads no tools, and does not pass inherited production credentials to subprocesses. Requires Python 3.12+, existing Node 24+, .NET 8 SDK (use a verified official package), and locally installed tree-sitter + tree-sitter-c-sharp. It exports test logs and a JSON manifest; a missing prerequisite/failure is a blocked/failed check rather than a pass.

```sh
python qa/local-release-gate.py --commit <full-40-character-commit> \
  --node /path/to/node --dotnet-root /path/to/dotnet \
  --evidence-dir /path/to/new-empty-evidence-directory
```

Optional `--apk /path/to/artifact.apk --artifact-source <exact-commit-from-Unity-dashboard>` checks archive integrity, APK shape, size and SHA-256 and rejects mismatched claimed source. The commit claim is operator-supplied provider evidence; the ZIP cannot prove provenance or a valid signature by itself. No install, no release keys or secrets, no phone result. Store provider source attestation and official artifact URL independently.

Baseline exact wave6 d72f241482a264853616b793a8720d5c9d425766 passed the helper's 62 Node tests, 88 portable C# checks, 17 C# syntax parses and four-client full real-duration local race. Two further negative HTTP regression cases check late active-boxing reconnect cannot revive a forfeited fight or double-charge entry (409, two entries, exact synthetic wallet ledger), and cross-account order/support access, player/admin authorization and disabled provider behavior (zero provider calls). No economic or production behavior changed by this wave.

## Main moved independently
At observation main 465a89b1f61bde3f41203dc62cdd8a95b26b218a (RC7) added 24-hour aggregate mobile sign-in diagnostics and match operations; 47/47 Node tests passed in a separate exact-source archive. Explicit-base comparison with RC6 b49d7d6a1a721ea51aabcb0db83ed49c321948a5 identifies conflicts in backend/server.mjs and backend/public/admin.js. Keep the exact wave6 QA target pinned while it builds; integrate and test both sets independently before any production merge. Do not silently roll back main or deploy these diagnostics based on local tests.

## Production gates still required
- Android physical play: Boxing, Sprint, Racing, controls, visuals, sound, performance, resume; upgrade compatibility/signing and verified actual artifact.
- Isolated staging: authorized actual account/role, recovery, multiplayer and failure testing; no real payment until explicit provider and testing approval.
- Owner-approved economics, private room participation/rewards, seasons, admin MFA/enrollment/recovery and role boundaries. Existing virtual AC rules unchanged.
- Operations and backup/restore readiness, load/capacity, provider validation, platform eligibility and signed release independently approved. A local pass is not an investor/production readiness certification.
