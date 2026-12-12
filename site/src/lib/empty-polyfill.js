// Every browser in site/package.json's browserslist natively implements the ES2019-ES2023 methods Next's
// polyfill-module ships (Array.at/flat/flatMap, Object.fromEntries/hasOwn, String.trimStart/trimEnd,
// Promise.finally, Symbol.description, URL.canParse). Aliasing polyfill-module here removes the 14 KiB legacy
// polyfill bundle flagged by Lighthouse's legacy-javascript-insight.
export {};
