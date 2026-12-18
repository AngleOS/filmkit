// Live preview keeps a build directory in step with the film's sources: its folder, the kit, the theme and the data
// files its scenes read. Each changed file is copied in on its own, never the whole build again, because HyperFrames
// Studio watches the build directory and reloads the preview on any file in it (0.8.186: a recursive fs.watch,
// debounced 30–300 ms). Removing and recreating the directory would end that watch on macOS.
import { cpSync, existsSync, rmSync, watch } from "node:fs";
import { dirname, join } from "node:path";
import { PACKAGE, openFilm } from "../studio.js";
import { compileTheme, OWN, writeMaster } from "./assemble.js";

/** How long the sources stay quiet before a batch is copied: one save is often several events (write, rename). */
const QUIET_MS = 50;
const THEME = join("kit", "theme");

/** @typedef {{ dir: string, to: string }} Source  a source directory, and where it lands in the build */

/**
 * The film's sources, as assemble() lays them out.
 * @param {import("../studio.js").Studio} studio
 * @param {import("../studio.js").Film} film
 * @returns {Source[]}
 */
export const sources = (studio, film) => [
  { dir: film.dir, to: "" },
  { dir: join(PACKAGE, "kit"), to: "kit" },
  ...studio.theme.dirs.map((dir) => ({ dir, to: THEME })),
];

/**
 * Writes the master into the build again, sized for `format`, from the film as it is now: opened afresh, so its data
 * files are read again and a master saved mid-edit fails as openFilm says, leaving the last good one in the build.
 * @param {import("../studio.js").Studio} studio
 * @param {import("../studio.js").Film} film
 * @param {string} out
 * @param {string} format
 * @returns {import("../studio.js").Film} the film as opened
 */
export function remaster(studio, film, out, format) {
  const now = openFilm(studio, film.name);
  writeMaster(out, now.html, format);
  return now;
}

/**
 * Brings one changed path of a source into the build: anything but the film's own files (the master, which
 * remaster() writes, and sound.json) is copied, or removed from the build when it's gone from the source.
 * @param {string} out  the build directory
 * @param {Source} source
 * @param {string} name  the changed path, relative to the source
 * @returns {string | null} the path it changed in the build, or null when there was nothing to change
 */
export function syncChange(out, source, name) {
  if (source.to === "" && OWN.has(name)) return null;
  const from = join(source.dir, name);
  const to = join(out, source.to, name);
  if (existsSync(from)) cpSync(from, to, { recursive: true });
  else if (existsSync(to)) rmSync(to, { recursive: true });
  else return null; // an editor's temporary file, gone again before the copy
  return join(source.to, name);
}

/**
 * Watches the film's sources and copies each change into `out` once they go quiet, until closed. A saved master or
 * data file writes the master again. A change that can't be brought in, like a master saved mid-edit without its
 * root, is reported and watching goes on.
 * @param {import("../studio.js").Studio} studio
 * @param {import("../studio.js").Film} film
 * @param {string} out  a build directory assemble() wrote
 * @param {string} format
 * @param {{ onChange: (path: string) => void, onError: (path: string, error: Error) => void }} report
 */
export function watchSources(studio, film, out, format, { onChange, onError }) {
  /** @type {Map<string, [Source | null, string]>} a changed path, and its source (null for a data file's folder) */
  const pending = new Map();
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  /** @param {string} path @param {Source | null} source @param {string} name */
  const changed = (path, source, name) => {
    // A data file in the film's folder is seen twice: the film's watcher copies it too.
    if (!source && pending.has(path)) return;
    pending.set(path, [source, name]);
    clearTimeout(timer);
    timer = setTimeout(flush, QUIET_MS);
  };
  let data = new Set(film.data);
  /** @type {Map<string, import("node:fs").FSWatcher>} each data file's folder, watched on its own level */
  const folders = new Map();
  const watchData = () => {
    const wanted = new Set([...data].map((file) => dirname(file)));
    for (const [dir, watcher] of folders) {
      if (wanted.has(dir)) continue;
      watcher.close();
      folders.delete(dir);
    }
    for (const dir of wanted) {
      if (folders.has(dir)) continue;
      const watcher = watch(dir, (_, name) => name && changed(join(dir, name), null, name)).on("error", (e) => onError(dir, e));
      folders.set(dir, watcher);
    }
  };
  const flush = () => {
    let master = false;
    for (const [path, [source, name]] of pending) {
      if (data.has(path) || (source?.to === "" && name === "index.html")) master = true;
      if (!source) continue;
      try {
        const done = syncChange(out, source, name);
        if (done) onChange(done);
      } catch (e) {
        onError(join(source.to, name), /** @type {Error} */ (e));
      }
    }
    // A theme folder's brand.js, copied in, replaces the compiled one: compile it again over the copy.
    if ([...pending.values()].some(([source]) => source?.to === THEME)) compileTheme(studio, join(out, THEME));
    pending.clear();
    if (!master) return;
    try {
      data = new Set(remaster(studio, film, out, format).data);
      watchData();
      onChange("index.html");
    } catch (e) {
      onError("index.html", /** @type {Error} */ (e));
    }
  };
  const watchers = sources(studio, film).map((source) =>
    watch(source.dir, { recursive: true }, (_, name) => name && changed(join(source.dir, name), source, name)).on("error", (e) => onError(source.to || ".", e)),
  );
  watchData();
  return {
    /** Sizes the master for another format; Studio reloads on it like on any save. @param {string} next */
    show(next) {
      remaster(studio, film, out, next);
      format = next;
    },
    close() {
      clearTimeout(timer);
      for (const watcher of [...watchers, ...folders.values()]) watcher.close();
    },
  };
}
