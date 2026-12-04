# filmkit

AI agents make brand films in HTML with it: a brief in; 16:9, 1:1, 4:5 and 9:16 videos out. The CLI is `src/cli/`,
the in-browser kit `kit/`, themes `themes/`, user docs `docs/`. Plain ESM JavaScript with JSDoc types; `node --test`.

- New behaviour ships with tests; a bug fix starts with a failing test. Tests stay offline and deterministic.
- The CLI never prompts without a TTY, or with `--yes` or `--json`; `--json` output is stable and failures exit
  non-zero.
- Inside a scene, pass the kit helpers elements, never selector strings.
- Making or changing a film: read `skills/filmkit/SKILL.md` first.
- Comments explain why (a renderer quirk, a feed's safe zone), never narrate.
