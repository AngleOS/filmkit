---
type: decision
id: D-005
date: 2026-11-12
---
## D-005 · 2026-11-12 · MIT licence; third-party code keeps its own
**Decision.** filmkit is MIT. The rest keep their own licences, listed in `THIRD_PARTY.md`:
- the vendored `sound-sheet.mjs` and the launch-video research notes (MIT, AgentsORG/design-engineering);
- the default theme's Geist fonts (OFL);
- lucide icons (ISC);
- GSAP (its standard no-charge licence, through npm);
- HyperFrames (Apache-2.0, through npx).

**Why.** It's the most permissive choice that stays compatible with everything we bundle.
