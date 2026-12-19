# Changelog

## [0.4.0](https://github.com/AngleOS/filmkit/compare/v0.3.0...v0.4.0) (2026-12-19)


### Features

* **seo:** serve IndexNow key file and notify IndexNow on production deploy ([#264](https://github.com/AngleOS/filmkit/issues/264)) ([11d941d](https://github.com/AngleOS/filmkit/commit/11d941dc0baab38c6cd86b64aa587431bb56dada))

## [0.3.0](https://github.com/AngleOS/filmkit/compare/v0.2.0...v0.3.0) (2026-12-18)


### Features

* **build:** bind bars and counter to CSV or JSON data files ([#254](https://github.com/AngleOS/filmkit/issues/254)) ([a700aea](https://github.com/AngleOS/filmkit/commit/a700aea14630ca98cb5a089f0a8b9c4240f2ce96))

## [0.2.0](https://github.com/AngleOS/filmkit/compare/v0.1.0...v0.2.0) (2026-12-18)


### Features

* **agents:** the MCP server registers as `npx -y filmkit mcp`, and the installers default to the npm package ([#137](https://github.com/AngleOS/filmkit/issues/137)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **brand:** `filmkit brand --font` downloads a Google Fonts family, with its licence, for titles and text ([#115](https://github.com/AngleOS/filmkit/issues/115)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **brand:** `filmkit brand --from-url` reads a brand from its website ([#141](https://github.com/AngleOS/filmkit/issues/141)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **brand:** in a terminal, `filmkit brand` asks a few questions and shows a still of the brand to approve ([#142](https://github.com/AngleOS/filmkit/issues/142)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **setup:** setup's brand step is `filmkit brand`, and `filmkit doctor` checks for ffprobe, which renders need ([#140](https://github.com/AngleOS/filmkit/issues/140)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **themes:** the Angle theme's colours, logos and fonts come from `@angleos/brand` ([#170](https://github.com/AngleOS/filmkit/issues/170), [#187](https://github.com/AngleOS/filmkit/issues/187), [#191](https://github.com/AngleOS/filmkit/issues/191)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **tour:** `filmkit tour` makes a first film one command at a time, checking, showing and rendering it, and explains each step ([#107](https://github.com/AngleOS/filmkit/issues/107)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))


### Bug Fixes

* **contact:** HyperFrames' output no longer breaks the setup and tour walkthroughs, and a failed snapshot shows its last lines ([#140](https://github.com/AngleOS/filmkit/issues/140)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
* **explain:** `data-layout-allow-occlusion` goes on the covered text, where HyperFrames reads it ([#145](https://github.com/AngleOS/filmkit/issues/145)) ([e56e691](https://github.com/AngleOS/filmkit/commit/e56e69197d50b44225d52a9e741e350617b6a915))
