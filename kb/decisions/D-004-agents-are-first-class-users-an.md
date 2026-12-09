---
type: decision
id: D-004
date: 2026-11-12
---
## D-004 · 2026-11-12 · Agents are first-class users: an MCP server and a skill, and frames they can see
**Decision.** Everything the CLI does is also an MCP tool. `snapshot_film` and `contact_sheet` return images, so the
model reviews its own frames. A skill (`skills/filmkit/`) teaches the workflow: brief, research, claims, build, check,
look, render. The CLI's `--json` output and exit codes are stable.

**Why.** Looking at the frames is what caught the 9:16 overlaps in every Angle film. An agent that can't see its
output ships broken layouts.
