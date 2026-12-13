import trimUiSources, { pruneUnusedUiCss } from "./scripts/postcss-trim-ui-sources.mjs";

export default {
  plugins: [trimUiSources(), "@tailwindcss/postcss", pruneUnusedUiCss()],
};
