---
type: decision
id: D-010
date: 2026-11-13
---
## D-010 · 2026-11-13 · check warns of text under the safe box, through HyperFrames' caption band
**Decision:** `check` gives `hyperframes check` the band under `AL.safe` as its `--caption-zone`, sampled once in each
timed scene, two thirds in. Text it finds there is a `safe_zone` warning. The safe box is read from `kit/layout.js`
itself (run in a Node vm), so the check and the scenes can't disagree.
**Why:** HyperFrames 0.8.186 has no safe-box check, and Filmkit runs no browser of its own. The caption band measures
one rectangle, and the foot is where a feed's caption, buttons and progress bar hide the most. It's sampled once a
scene's words have arrived: words that rise in from below would otherwise be flagged on their way in. A warning, not a
failure, because the feeds move their chrome when they redesign, and a lower third can belong there
(`data-layout-allow-caption-zone`).
**Consequences:** the top and sides of the safe box are left to the review of the frames
(`skills/filmkit/references/review.md`). If HyperFrames gains a safe-box or several-band check, use it for all four
edges.
