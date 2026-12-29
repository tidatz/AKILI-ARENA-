# Wave 3 — offline sport rules and guided controls
Prior candidate: 8bc1331095beed549d6fdb733acd889213124f7e. QA8 was queued with that exact override before this wave. Do not claim these newer changes are in QA8.

## Changes
- Boxing practice aligns with authoritative legacy server: 45s rounds, 10s rest, 170s limit; 7 HP/2 points normal hit, 10 HP/3 points live counter, defense scores 1 and earns focus, 100% focus restores 24 stamina. Continuous stamina recovery matches server cadence; ranked ordering/eligibility mirrored for offline result only.
- Sprint practice uses 200m, 70s cap, eight-symbol rhythm, 180ms cooldown, matching server's correct/miss stamina, 900ms stride/2400ms boost, focus and nonparticipation eligibility. No coins, LP, XP or live calls. The drill permits four difficulty levels; no fake rewards.
- Native source provides a separate sport training setup, in-match status meters, logical disabling of unavailable controls, three upcoming rhythm symbols, and useful offline result details. Device-local sound mute, language, performance target, gas mode, circuit and difficulty are saved.
- Existing Free Tier QA target only; no production deploy, store submission, financial data or gameplay monetization change.

## Evidence and gates
Portable Roslyn compilation of actual ArenaPractice, ArenaProtocol and ArcadeRaceDrive with resource-only stub: 56/56 assertions (10 new), including score, damage, focus gating, cooldown, wrong/correct stride, duration and idle exclusion. Node tests of candidate: 40/40. C# syntax parse: 14 sources, not Unity compile. Full Unity layout, animation, physical controls, persisted-device settings and responsiveness remain unverified. FPS setting is a target not measured FPS.

Independent main advanced to b49d7d6a1a721ea51aabcb0db83ed49c321948a5 on Dec 29; isolated read-only copy passed 45/45 Node tests. Main now includes account/profile, support/operations and recovery changes. Explicit three-way preview against original 35e7d348c74251f59f6d1a19b5677caae1765579 found overlapping account HTML/JS, package metadata, server health and release test edits. Preserve both sides: rebase/reconcile in an isolated candidate with functional and authorization tests before any approved production merge; do not replace main with this older feature branch. No backend operations claims from separate main tests.
