# Third-party components

| Component | Where | Licence | Source |
|---|---|---|---|
| HyperFrames | renderer, run through `npx` at a pinned version | Apache-2.0 | https://github.com/heygen-com/hyperframes |
| GSAP | npm dependency `gsap` (3.14.2), copied into each build as `kit/vendor/gsap.min.js` | GSAP Standard "no charge" licence | https://gsap.com/standard-license |
| Clack prompts | npm dependency `@clack/prompts` (1.9.0), the questions `filmkit setup` asks in a terminal | MIT | https://github.com/bombshell-dev/clack |
| sound-sheet.mjs | `kit/sound/vendor/sound-sheet.mjs`, with its `LICENSE` | MIT | https://github.com/AgentsORG/design-engineering |
| Launch-video research notes | `skills/filmkit/references/research/` | MIT | AgentsORG/design-engineering |
| Geist, Geist Mono | `themes/angle/brand/fonts/` (with `OFL.txt`; built from `@angleos/brand` on install), which `default` and `paper` use | SIL OFL 1.1 | https://github.com/vercel/geist-font |
| lucide icons | `kit/icons.js`, a subset taken from lucide-react 1.61 (licence in `kit/LICENSE-lucide.txt`); the plus and arrow-up paths in `kit/scenes/composer.html` | ISC | https://lucide.dev |

Each vendored file keeps its upstream header. Add a row here when you vendor anything.

The Angle name, logo, mark, wordmark and brand lines (`themes/angle/brand/`, `themes/angle/brand.js`, `brand/`) are Angle's trademarks: see `TRADEMARKS.md`.
