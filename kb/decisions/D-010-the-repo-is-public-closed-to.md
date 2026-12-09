---
type: decision
id: D-010
date: 2026-11-13
---
## D-010 · 2026-11-13 · The repo is public, closed to outside interaction

**Decision:** AngleOS/filmkit went public on 2026-11-13, history and issues as they were, after a leak review (no
secrets in 380 commits, every PR ref, or 463 issue and PR texts; what's exposed is internal detail: host names, session
ids, the owner's commit emails). Only the owner pushes or opens PRs, so the repo is closed to everyone else:
- an org-wide interaction limit, `collaborators_only`, stops outsiders opening issues or PRs or commenting. That also
  keeps agentd's intake (issue forms that label `agent`, `/agent` and review relays, triage, the Expert) to us,
  since agentd doesn't check authors. **It expires 2027-05-13**; renew it (`gh api -X PUT orgs/AngleOS/interaction-limits
  -f limit=collaborators_only -f expiry=six_months`) or gate agentd on `author_association` before then;
- fork PR workflows need approval from every outside contributor, and the default workflow token is read-only;
- CI runs on GitHub-hosted runners (#162; until then it was self-hosted, and the `Default` runner group allowed
  public repositories), so a fork's PR never reaches our machines, and the group is closed to public repos again.
**Why:** "peace of mind, not perfect": no secrets leak, and nobody outside can drive the fleet or the runners.
