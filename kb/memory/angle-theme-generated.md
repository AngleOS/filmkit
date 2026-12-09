---
name: angle-theme-generated
description: themes/angle/brand/ and site's Angle brand files (logos, Geist fonts, palette, lockup marks, favicon) are built by npm install from the @angleos/brand devDependency (scripts/angle-theme.js) and gitignored; edit the brand, never commit them
verified: 2026-12-09
source: "AngleOS/filmkit#190 (supersedes #170/#172's committed output); scripts/angle-theme.js, test/angle-theme.test.js, test/brand-copies.test.js, D-20261209-angle-theme-from-npm"
metadata:
  type: project
---

`npm install` / `npm ci` (the `prepare` script, also run by `npm publish`) runs `scripts/angle-theme.js` against the
`@angleos/brand` devDependency (public on `https://packages.anglehq.net/`, named in `.npmrc`). It writes, all
gitignored:
- `themes/angle/brand/`, the angle theme's base layer (`themes/angle/theme.json` has `"extends": "./brand"`): a
  `theme.json` with the brand's colours (grounds, accent, `accentOn.paper`, `text.onPaper`, `text.wordmark`), the logo
  SVGs and Geist fonts the hand `theme.json` names, `palette.css` (`--angle-*`, which `tokens.css` `@import`s) and a
  `brand.js` setting `KB.angleMarks` (the icon's two pieces, the wordmark, the lockup's box) for `themes/angle/brand.js`;
- `site/src/app/icon.svg`, `site/src/app/angle-palette.css` (imported by `globals.css`) and `site/src/lib/angle-brand.ts`.

A brand release reaches filmkit by bumping `@angleos/brand` in `package.json`/`package-lock.json`, nothing else: no
design sync, no committed copies. `site.yml` runs the root's `npm ci` before the site's pnpm steps, and runs on a
change to `package-lock.json`. The build (`src/build/assemble.js`) copies each theme layer into `kit/theme/` once, so
`brand/` lands there flat, not as `kit/theme/brand/`.

`test/angle-theme.test.js` checks the layer and site files are what the generator writes from the installed package,
that git ignores them, and that the hand `theme.json` sets none of the layer's colours. `test/brand-copies.test.js`
fails when a brand colour (Night, Castleton, Pear), a mark's path data or a Geist font file turns up in a tracked file,
unless its `ALLOWED` list gives the file and a reason (colours only; `kb/` is skipped).

The brand's tokens leave out the photo colourways (`mono-*`), so the on-light lockup's Night-on-Night is set in the
generator, not read from a colourway.
