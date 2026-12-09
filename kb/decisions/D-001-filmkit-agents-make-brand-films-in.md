---
type: decision
id: D-001
date: 2026-11-12
---
## D-001 · 2026-11-12 · filmkit: agents make brand films in HTML, from one master into four formats
**Decision.** filmkit is an open-source kit plus tooling: a studio layout, a CLI, an MCP server and an agent skill.
With it, an AI agent turns a brief into a finished short film: 16:9, 1:1, 4:5 and 9:16, with generated sound and
sidecar captions. It is extracted from the kit that made Angle's beta films ([[projects/filmkit/Origins]]). The owner
asked for it on 2026-11-12, "so my friend can make the same videos with ai agents".

**Why:**
- The Angle films showed that agents can make good films when three things hold:
  - the film is code;
  - the kit fixes the look and motion;
  - there is a hard "done" check: it passes in every format, and the agent has looked at its frames.
- None of that is specific to Angle except the brand.

**Alternatives:**
- Keep it inside angle-ai: nobody else can use it.
- Wrap a hosted video API: the cost, the lock-in, and agents can't diff or review a film.
