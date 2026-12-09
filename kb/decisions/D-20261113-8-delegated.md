---
type: decision
id: D-20261113-8-delegated
date: 2026-11-13
---
- **D-20261113-8-delegated** (AngleOS/filmkit#8, 2026-11-13 05:55 UTC): The explainer and product-demo templates run to their scenes' own motion, about 31 s and about 26 s instead of 40 s and 30 s, so they pass check with no dead_stretch warnings and no data-hold padding. *Why:* A — Tighten the beats to the kit scenes' own motion: explainer about 31 s and product-demo about 26 s. That makes both templates pass `check` in all four formats with no dead_stretch warnings. In the same PR, update the lengths and beat times in kb/Templates.md and in each template's brief.md beats table. Why: - Templates teach. A starting film that comes with five warnings per format teaches users to ignore `check`, so C is out. - B misuses `data-hold`. It's meant for stillness that is the point, like the statement held over its motif (Templates.md). Here the holds are just padding, and the d *Reverse:* Set explainer back to 40 s and product-demo back to 30 s in templates/ and kb/Templates.md, and add real motion or data-hold to fill the stretched beats. (decided by the Expert)
