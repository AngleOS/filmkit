---
name: angle-theme-generated
description: themes/angle and site's Angle brand files (logos, Geist fonts, palette, lockup marks, favicon) are written by scripts/angle-theme.js from @angleos/brand; edit the brand, not those parts
verified: 2026-12-07
source: "AngleOS/filmkit#170, AngleOS/filmkit#172; scripts/angle-theme.js, test/angle-theme.test.js"
metadata:
  type: project
---

`npm run angle-theme -- <@angleos/brand package folder>` rewrites:
- `themes/angle/`'s `logo/*.svg` and `fonts/` whole, and in place the brand's colours in `theme.json` (by field, via
  jsonc-parser so the hand formatting stays), the `angle-theme: palette` block of `tokens.css` and the
  `angle-theme: marks` block of `brand.js`;
- `site/`'s `src/app/icon.svg` and `src/lib/angle-brand.ts` whole (imported by `lockup.tsx` and `layout.tsx`), and in
  place the `angle-theme: palette` block of `src/app/globals.css`;
- `test/fixtures/angle-brand/` with only the public subset already published in `themes/angle/` (flat palette, `night`
  colourway, mark paths), never private `@angleos/brand` source or assets (`AngleOS/design` D-007 keeps the package
  private and skips `vendor/` in this public repo).

Everything outside those blocks is filmkit's own. `test/angle-theme.test.js` fails when the committed theme or site
brand files differ from what the generator writes from `test/fixtures/angle-brand/`.

The brand's tokens leave out the photo colourways (`mono-*`), so the on-light lockup's Night-on-Night is set in the
generator, not read from a colourway.
