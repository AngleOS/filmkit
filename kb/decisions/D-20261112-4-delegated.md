---
type: decision
id: D-20261112-4-delegated
date: 2026-11-12
---
- **D-20261112-4-delegated** (AngleOS/filmkit#4, 2026-11-12 21:45 UTC): filmkit's sound is dry foley over the tonal pad only: the sound.json "bed" value is the pad's gain in dB and is stripped before the vendored sound-sheet, so films no longer get sound-sheet's accidental default 43 Hz sub drone that angle-ai's films carried. *Why:* B — Dry foley. Before handing the score to the vendored sound-sheet, remove `bed` from it. In filmkit, `bed` means one thing only: the pad's gain in dB for the mix, default −12. Why: - I checked the source. `video.sh:76` reads `score.bed` as the pad gain. sound-sheet's `renderBed(sheet.bed)` (vendor line ~510) sees a truthy `-12` and renders its default drone: a 43.1 Hz sub at −18 plus its own −27 pad. The angle-ai README (§ Sound) and the `mix.sh` header both describe dry foley over the tonal pad, so the drone was an accident, not a choice. - Angle's product films stay in angle-ai (D-007), so *Reverse:* Stop stripping "bed" from the score passed to kit/sound/vendor/sound-sheet.mjs, so the default drone (43.1 Hz, −18) comes back under the pad. (decided by the Expert)
