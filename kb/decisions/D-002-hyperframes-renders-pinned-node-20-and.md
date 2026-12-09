---
type: decision
id: D-002
date: 2026-11-12
---
## D-002 · 2026-11-12 · HyperFrames renders, pinned; Node ≥ 20 and ffmpeg are the only requirements
**Decision.** Films render through HyperFrames (HeyGen, Apache-2.0), pinned to one version by the CLI (0.8.186 at
extraction) and run through `npx`. GSAP comes from npm (`gsap`), not a vendored copy. The kit's Python helpers (sound
cue resolution, the loop seam gate, subtitles) are ported to Node, so installing filmkit means Node and ffmpeg.

**Why.**
- The pin is what makes a re-render identical.
- Fewer runtimes means fewer ways for a friend's machine to fail.

**Alternatives:**
- Remotion: React-first, with a licence that charges companies.
- A custom Puppeteer renderer: we'd own frame timing and audio muxing.
