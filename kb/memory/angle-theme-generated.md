---
name: angle-theme-generated
description: themes/angle and site's Angle brand files (logos, Geist fonts, palette, lockup marks, favicon) are written by scripts/angle-theme.js from @angleos/brand; edit the brand, not those parts
verified: 2026-12-08
source: "AngleOS/filmkit#170, AngleOS/filmkit#172, AngleOS/design#50; scripts/angle-theme.js, test/angle-theme.test.js, test/brand-copies.test.js"
metadata:
  type: project
---

`npm run angle-theme -- <@angleos/brand package folder>` (an unpacked `brand-v*` release, the tarball's `package/`, or
a design checkout's `packages/brand`) rewrites:
- `themes/angle/`'s `logo/*.svg` and `fonts/` whole, and in place the brand's colours in `theme.json` (by field, via
  jsonc-parser so the hand formatting stays), the `angle-theme: palette` block of `tokens.css` and the
  `angle-theme: marks` block of `brand.js`; and `.brand-version` (`@angleos/brand <version>`), the release it came from;
- `site/`'s `src/app/icon.svg` and `src/lib/angle-brand.ts` whole (imported by `lockup.tsx` and `layout.tsx`), and in
  place the `angle-theme: palette` block of `src/app/globals.css`;
- `test/fixtures/angle-brand-<version>/` (dropping the previous version's) with only the public subset already
  published in `themes/angle/` (flat palette, `night` colourway, mark paths), never private `@angleos/brand` source or
  assets.

The brand package is never vendored here: `@angleos/brand` is private and filmkit is public
(design D-20261208-50-delegated, design#50), so the generated output stays committed.

Everything outside those blocks is filmkit's own. `test/angle-theme.test.js` fails when the committed theme or site
brand files differ from what the generator writes from the fixture `.brand-version` names. `test/brand-copies.test.js`
fails when a brand colour (Night, Castleton, Pear), a mark's path data or a Geist font file turns up in a tracked file
the generator didn't write, unless its `ALLOWED` list gives the file and a reason (colours only; `kb/` is skipped).

The brand's tokens leave out the photo colourways (`mono-*`), so the on-light lockup's Night-on-Night is set in the
generator, not read from a colourway.
