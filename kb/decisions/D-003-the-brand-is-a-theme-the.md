---
type: decision
id: D-003
date: 2026-11-12
---
## D-003 · 2026-11-12 · The brand is a theme; the studio holds content; the tool is a dependency
**Decision.** Everything brand-specific is a **theme** declared in `filmkit.json`: grounds, accent, text colours,
fonts, logo SVGs, motif. A user's films live in their own **studio** repo (`filmkit init`). filmkit ships the kit and
copies it into each build.

**Why:**
- Angle's kit hard-coded Night and Pear, the brand lines and the ANGLE lockup.
- A friend needs their own brand in minutes, without forking the tool.
- Updates never touch their films.
