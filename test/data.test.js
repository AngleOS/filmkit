import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assemble } from "../src/build/assemble.js";
import { bindData } from "../src/build/data.js";
import { formatHash } from "../src/build/hash.js";
import { startTags } from "../src/build/html.js";
import { watchSources } from "../src/build/watch.js";
import { openFilm, openStudio } from "../src/studio.js";

const CLI = fileURLToPath(new URL("../src/cli/index.js", import.meta.url));

/**
 * A copy of the fixture studio whose plain film mounts `scene` with `values`, and the data files given, by path.
 * @param {"bars" | "counter" | "title"} scene
 * @param {object} values
 * @param {Record<string, string>} [files]
 */
function studioWith(scene, values, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "filmkit-data-"));
  cpSync(new URL("fixtures/studio", import.meta.url), dir, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const page = join(dir, "films", "plain", "index.html");
  const attr = JSON.stringify(values).replaceAll("'", "&#39;");
  const host = `<div id="chart" data-composition-id="chart" data-composition-src="kit/scenes/${scene}.html" data-start="0" data-duration="3" data-track-index="1" data-variable-values='${attr}'></div>\n`;
  writeFileSync(page, readFileSync(page, "utf8").replace("</div>\n", `$&${host}`));
  const studio = openStudio(dir);
  return { dir, studio, page, open: () => openFilm(studio, "plain") };
}

/** The values the scene is given, as HyperFrames reads them. @param {string} html */
const values = (html) => JSON.parse(startTags(html).find((t) => t.attrs.id === "chart")?.attrs["data-variable-values"] ?? "null");

const REVENUE = 'year,revenue,users\n2023,"1,900",12\n2024,"$2,600",15\r\n\n"2025, so far",3700.5,"19"\n';

test("bars take every row of a CSV: the first column labels, the second values", () => {
  const { open, dir } = studioWith("bars", { data: "@data/revenue.csv", highlight: "2024" }, { "data/revenue.csv": REVENUE });
  const film = open();
  assert.deepEqual(values(film.html), { data: "2023: 1900\n2024: 2600\n2025, so far: 3700.5", highlight: "2024" });
  assert.deepEqual(film.data, [join(dir, "data", "revenue.csv")]);
});

test("dataLabel and dataValue name other columns, and leave the scene's values", () => {
  const { open } = studioWith("bars", { data: "@data/revenue.csv", dataLabel: "year", dataValue: "users" }, { "data/revenue.csv": REVENUE });
  assert.deepEqual(values(open().html), { data: "2023: 12\n2024: 15\n2025, so far: 19" });
});

test("a CSV from a spreadsheet reads: a BOM, a semicolon or tab separator, spaces and signs in its figures", () => {
  const { open } = studioWith("bars", { data: "@q.csv" }, { "q.csv": "﻿quarter;net\nQ1;−1 200\nQ2;+12.5%\nQ3;€0.75\n" });
  assert.equal(values(open().html).data, "Q1: -1200\nQ2: 12.5\nQ3: 0.75");
  const tabbed = studioWith("bars", { data: "@t.csv" }, { "t.csv": "a\tb\nx\t3\n" });
  assert.equal(values(tabbed.open().html).data, "x: 3");
});

test("bars take a JSON array of objects, or one object of label: value", () => {
  const rows = [{ team: "North", won: 12 }, { team: "South", won: "1,040" }];
  const array = studioWith("bars", { data: "@data/won.json", dataLabel: "team" }, { "data/won.json": JSON.stringify(rows) });
  assert.equal(values(array.open().html).data, "North: 12\nSouth: 1040");
  const object = studioWith("bars", { data: "@data/won.json" }, { "data/won.json": '{"Jan": 12, "Feb": 19.5}' });
  assert.equal(values(object.open().html).data, "Jan: 12\nFeb: 19.5");
});

test("a counter takes the first row's value, or the row dataRow names", () => {
  const first = studioWith("counter", { value: "@data/revenue.csv", lead: "Revenue" }, { "data/revenue.csv": REVENUE });
  assert.deepEqual(values(first.open().html), { value: 1900, lead: "Revenue" });
  const named = studioWith("counter", { value: "@data/revenue.csv", dataRow: 2024, dataValue: "users" }, { "data/revenue.csv": REVENUE });
  assert.deepEqual(values(named.open().html), { value: 15 });
  const single = studioWith("counter", { value: "@total.csv" }, { "total.csv": "frames\n12480\n" });
  assert.deepEqual(values(single.open().html), { value: 12480 });
});

test("a counter takes JSON: a row of an array, or a key of an object", () => {
  const array = studioWith("counter", { value: "@k.json", dataRow: "web", dataValue: "visits" }, { "k.json": '[{"site":"app","visits":10},{"site":"web","visits":42}]' });
  assert.deepEqual(values(array.open().html), { value: 42 });
  const object = studioWith("counter", { value: "@k.json", dataRow: "frames" }, { "k.json": '{"films": 3, "frames": 12480}' });
  assert.deepEqual(values(object.open().html), { value: 12480 });
});

test("a bound value stays one attribute: quotes and ampersands in the file survive the master", () => {
  const { open } = studioWith("bars", { data: "@d.csv", source: "Acme's books" }, { "d.csv": "who,n\n\"R&D, \"\"core\"\"\",3\nO'Brien <ops>,4\n" });
  const { html } = open();
  assert.deepEqual(values(html), { data: 'R&D, "core": 3\nO\'Brien <ops>: 4', source: "Acme's books" });
  assert.equal(startTags(html).filter((t) => t.attrs.id === "chart").length, 1);
});

test("only bars' data and counter's value bind: copy starting with @ is left as written", () => {
  const { open } = studioWith("title", { text: "@data/revenue.csv" });
  const film = open();
  assert.equal(values(film.html).text, "@data/revenue.csv");
  assert.deepEqual(film.data, []);
  const plain = bindData("/studio", "f", '<div data-composition-src="kit/scenes/bars.html" data-variable-values=\'{"data":"@handle: 3"}\'></div>');
  assert.deepEqual(plain.data, []);
});

test("a missing file, or one outside the studio, is data_file", () => {
  assert.throws(studioWith("bars", { data: "@data/gone.csv" }).open, {
    code: "data_file",
    message: /^films\/plain\/index\.html: "chart" reads data\/gone\.csv, and the studio has no such file\. .*: "data": "@data\/revenue\.csv"$/,
  });
  assert.throws(studioWith("counter", { value: "@../outside.csv" }).open, { code: "data_file", message: /which is outside the studio/ });
});

test("a file that isn't CSV or JSON as a table is data_format, at its line", () => {
  const { open, dir } = studioWith("bars", { data: "@d.json" }, { "d.json": '[{"a": 1},\n{"a": 2,}]' });
  assert.throws(open, { code: "data_format", message: new RegExp(`^d\\.json can't be read as figures: it isn't valid JSON: .*Fix it at: ${dir}/d\\.json:2$`) });
  assert.throws(studioWith("bars", { data: "@d.json" }, { "d.json": "[1, 2]" }).open, { code: "data_format", message: /not an array of objects or one object of label: value/ });
  assert.throws(studioWith("bars", { data: "@d.json" }, { "d.json": "12" }).open, { code: "data_format" });
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": 'a,b\nx,"3\n' }).open, { code: "data_format", message: /no closing quote\. Fix it at: .*d\.csv:2$/ });
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": "\n\n" }).open, { code: "data_format", message: /it's empty/ });
  assert.throws(studioWith("bars", { data: "@data/sheet.xlsx" }, { "data/sheet.xlsx": "PK" }).open, {
    code: "data_format",
    message: /^data\/sheet\.xlsx can't be read as figures: filmkit reads \.csv and \.json files\. Export it as CSV and name that, as in: "data": "@data\/revenue\.csv"$/,
  });
});

test("a column the file doesn't have is data_column, naming the ones it has", () => {
  assert.throws(studioWith("bars", { data: "@d.csv", dataValue: "Revenue" }, { "d.csv": REVENUE }).open, {
    code: "data_column",
    message: /"chart" reads the column "Revenue" of d\.csv, which has year, revenue, users\. Name one of them, as in: "dataValue": "year"$/,
  });
});

test("no rows, or no row dataRow names, is data_row", () => {
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": "year,revenue\n" }).open, { code: "data_row", message: /which has no rows under its header/ });
  assert.throws(studioWith("counter", { value: "@d.csv", dataRow: "2030" }, { "d.csv": REVENUE }).open, {
    code: "data_row",
    message: /reads the row "2030" of d\.csv, which has 2023, 2024, 2025, so far\. Name one of them, as in: "dataRow": "2023"$/,
  });
});

test("a value that isn't a number is data_number, at its line or item", () => {
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": "year,revenue\n2023,12\n2024,n/a\n" }).open, {
    code: "data_number",
    message: /^d\.csv, line 3: revenue is "n\/a", which isn't a number\./,
  });
  // A decimal comma can't be told from a thousands separator, so it isn't guessed at.
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": 'a,b\nx,"1,5"\n' }).open, { code: "data_number" });
  assert.throws(studioWith("bars", { data: "@d.csv" }, { "d.csv": "a,b\nx\n" }).open, { code: "data_number", message: /b is "", which/ });
  assert.throws(studioWith("counter", { value: "@d.json" }, { "d.json": '[{"n": null}]' }).open, { code: "data_number", message: /^d\.json, item 1: n is "null"/ });
});

test("filmkit explain covers each data code", () => {
  for (const code of ["data_file", "data_format", "data_column", "data_row", "data_number"]) {
    const { status, stdout } = spawnSync(process.execPath, [CLI, "explain", code, "--json"], { encoding: "utf8" });
    assert.equal(status, 0, code);
    assert.match(JSON.parse(stdout).why, /data file|CSV or JSON/, code);
  }
});

test("editing the data file changes the format's hash, and the build shows the new figures", () => {
  const { studio, dir, open } = studioWith("bars", { data: "@data/revenue.csv" }, { "data/revenue.csv": REVENUE });
  const before = formatHash(studio, open(), "16x9");
  assert.equal(formatHash(studio, open(), "16x9"), before);
  writeFileSync(join(dir, "data", "revenue.csv"), REVENUE.replace("3700.5", "4100"));
  const film = open();
  assert.notEqual(formatHash(studio, film, "16x9"), before);
  const out = assemble(studio, film, "16x9");
  assert.match(values(readFileSync(join(out, "index.html"), "utf8")).data, /2025, so far: 4100$/);
});

test("preview writes the master again when a data file is saved", { timeout: 5000 }, async (t) => {
  const { studio, dir, open } = studioWith("counter", { value: "@data/n.json" }, { "data/n.json": "[{\"n\": 1}]" });
  const film = open();
  const out = assemble(studio, film, "9x16", join(dir, "build", "plain", "preview"));
  /** @type {(path: string) => void} */
  let changed = () => {};
  const live = watchSources(studio, film, out, "9x16", { onChange: (path) => changed(path), onError: (path, error) => assert.fail(`${path}: ${error.message}`) });
  t.after(() => live.close());
  const saved = new Promise((resolve) => (changed = (path) => path === "index.html" && resolve(path)));
  // macOS starts listening a moment after watch() returns, so the save is repeated until it's seen.
  const save = () => writeFileSync(join(dir, "data", "n.json"), "[{\"n\": 7}]");
  save();
  const resave = setInterval(save, 200);
  t.after(() => clearInterval(resave));
  await saved;
  assert.deepEqual(values(readFileSync(join(out, "index.html"), "utf8")), { value: 7 });
});
