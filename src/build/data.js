// A chart's figures from a file in the studio: a bars scene's "data" or a counter's "value" can be "@" and a CSV or
// JSON file's path from the studio's folder ("@data/revenue.csv"). openFilm reads it into the string or number the
// scene already takes, so every build, check and MCP tool sees the figures the file holds now, and the file counts in
// the format's hash. Only these two variables bind: any other value starting with "@" is a line of copy, a handle.
import { existsSync, readFileSync } from "node:fs";
import { extname, isAbsolute, relative, resolve } from "node:path";
import { fail } from "../errors.js";
import { startTags } from "./html.js";

/** Each bindable scene's variable, and whether it takes every row ("rows") or one row's value ("value"). */
const BINDINGS = /** @type {Record<string, { variable: string, takes: "rows" | "value" }>} */ ({
  "kit/scenes/bars.html": { variable: "data", takes: "rows" },
  "kit/scenes/counter.html": { variable: "value", takes: "value" },
});
// A reference is "@" and a path: a bars line such as "@acme: 3" has a colon, so it stays a row.
const REF = /^@([^:\n]+)$/;
const KINDS = [".csv", ".json"];
/** The options a binding reads, taken out of the values the scene gets. */
const OPTIONS = ["dataLabel", "dataValue", "dataRow"];
const VALUES = /(\sdata-variable-values\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+)/;
// A figure as a spreadsheet exports it: a sign, a currency sign, thousands grouped by commas or spaces (never a bare
// comma, so a European "1,5" is an error rather than 15), decimals after a point, a percent sign.
const NUMBER = /^([-+−]?)\s*[$€£¥]?\s*(\d{1,3}(?:,\d{3})+|\d{1,3}(?:[   ]\d{3})+|\d+)?(\.\d+)?\s*%?$/;

/** @typedef {{ columns: string[], rows: unknown[][], places: string[] }} Table  `places`: where each row is in the file */

/**
 * The master with every data file it names read into its scenes' values, and those files' paths.
 * @param {string} studio  the studio's folder
 * @param {string} film  the film's name
 * @param {string} html
 * @returns {{ html: string, data: string[] }}
 */
export function bindData(studio, film, html) {
  /** @type {Set<string>} */
  const data = new Set();
  let out = html;
  for (const tag of startTags(html).reverse()) {
    const binding = BINDINGS[tag.attrs["data-composition-src"]];
    const raw = tag.attrs["data-variable-values"];
    if (!binding || !raw?.includes("@")) continue;
    let values;
    try {
      values = JSON.parse(raw);
    } catch {
      continue; // HyperFrames' lint names values that aren't JSON
    }
    const ref = typeof values?.[binding.variable] === "string" && values[binding.variable].match(REF);
    if (!ref) continue;
    const where = { film, id: tag.attrs.id ?? tag.attrs["data-composition-id"], variable: binding.variable, file: ref[1] };
    const path = resolve(studio, ref[1]);
    const inside = relative(studio, path);
    if (inside.startsWith("..") || isAbsolute(inside)) throw fail("data_file", { ...where, outside: true });
    if (!existsSync(path)) throw fail("data_file", where);
    if (!KINDS.includes(extname(path).toLowerCase())) throw fail("data_format", { file: ref[1], problem: "filmkit reads .csv and .json files", variable: binding.variable });
    data.add(path);
    const table = readTable(path, ref[1]);
    if (!table.rows.length) throw fail("data_row", where);
    const label = column(table, values.dataLabel, 0, where, "dataLabel");
    const value = column(table, values.dataValue, table.columns.length > 1 ? 1 : 0, where, "dataValue");
    /** @param {number} i */
    const figure = (i) => number(table.rows[i][value], { ...where, place: table.places[i], column: table.columns[value] });
    /** @param {number} i */
    const name = (i) => String(table.rows[i][label] ?? "").replace(/\s+/g, " ").trim();
    if (binding.takes === "rows") {
      values[binding.variable] = table.rows.map((_, i) => `${name(i)}: ${figure(i)}`).join("\n");
    } else {
      const labels = table.rows.map((_, i) => name(i));
      const i = values.dataRow === undefined ? 0 : labels.indexOf(String(values.dataRow).trim());
      if (i < 0) throw fail("data_row", { ...where, row: String(values.dataRow), labels });
      values[binding.variable] = figure(i);
    }
    for (const option of OPTIONS) delete values[option];
    const attr = JSON.stringify(values).replaceAll("&", "&amp;").replaceAll("'", "&#39;");
    const source = tag.source.replace(VALUES, (_, before) => `${before}'${attr}'`);
    out = out.slice(0, tag.index) + source + out.slice(tag.index + tag.source.length);
  }
  return { html: out, data: [...data] };
}

/**
 * The index of the column `name` names, else of the one at `fallback`.
 * @param {Table} table
 * @param {unknown} name
 * @param {number} fallback
 * @param {import("../errors.js").Params} where
 * @param {string} option
 */
function column(table, name, fallback, where, option) {
  if (name === undefined) return fallback;
  const i = table.columns.indexOf(String(name));
  if (i < 0) throw fail("data_column", { ...where, column: String(name), columns: table.columns, option });
  return i;
}

/**
 * A figure as a number: a JSON number as it is, a string as a spreadsheet writes it.
 * @param {unknown} cell
 * @param {import("../errors.js").Params} where
 */
export function number(cell, where) {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  const m = typeof cell === "string" ? cell.trim().match(NUMBER) : null;
  if (!m || !(m[2] || m[3])) throw fail("data_number", { ...where, cell: typeof cell === "string" ? cell : JSON.stringify(cell) ?? "" });
  return (m[1] === "-" || m[1] === "−" ? -1 : 1) * +((m[2] ?? "0").replace(/\D/g, "") + (m[3] ?? ""));
}

/**
 * A CSV or JSON file as columns and rows; a file that's neither, or has no header, is data_format.
 * @param {string} path
 * @param {string} file  as the film names it
 * @returns {Table}
 */
export function readTable(path, file) {
  const text = readFileSync(path, "utf8").replace(/^﻿/, "");
  return extname(path).toLowerCase() === ".json" ? jsonTable(text, path, file) : csvTable(text, path, file);
}

/** @param {string} text @param {string} path @param {string} file @returns {Table} */
function jsonTable(text, path, file) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    const { message } = /** @type {Error} */ (e);
    const position = +(message.match(/at position (\d+)/)?.[1] ?? text.length);
    const line = text.slice(0, position).split("\n").length;
    throw fail("data_format", { file, problem: `it isn't valid JSON: ${message.replace(/ in JSON at position.*/, "").replace(/\.$/, "")}`, at: `${path}:${line}` });
  }
  const shape = { file, problem: "it's JSON, but not an array of objects or one object of label: value", at: path };
  if (Array.isArray(value)) {
    if (value.some((row) => !row || typeof row !== "object" || Array.isArray(row))) throw fail("data_format", shape);
    const columns = [...new Set(value.flatMap((row) => Object.keys(row)))];
    if (value.length && !columns.length) throw fail("data_format", shape);
    return { columns, rows: value.map((row) => columns.map((c) => row[c])), places: value.map((_, i) => `item ${i + 1}`) };
  }
  if (!value || typeof value !== "object") throw fail("data_format", shape);
  const entries = Object.entries(value);
  return { columns: ["label", "value"], rows: entries, places: entries.map(([key]) => `"${key}"`) };
}

/**
 * RFC 4180 CSV: a header row, quoted fields (a quote in one doubled), CRLF or LF. A header with no comma takes ";" or
 * a tab as its separator when it has one, as a spreadsheet set to a European locale exports.
 * @param {string} text @param {string} path @param {string} file @returns {Table}
 */
function csvTable(text, path, file) {
  const head = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const sep = head.includes(",") ? "," : head.includes(";") ? ";" : head.includes("\t") ? "\t" : ",";
  /** @type {{ cells: string[], line: number }[]} */
  const records = [];
  /** @type {string[]} */
  let cells = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const end = () => {
    cells.push(quoted ? cell : cell.trim());
    cell = "";
    quoted = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && !cell.trim() && !quoted) {
      const close = findClose(text, i + 1);
      if (close < 0) throw fail("data_format", { file, problem: "a quoted field has no closing quote", at: `${path}:${line}` });
      const body = text.slice(i + 1, close);
      line += body.split("\n").length - 1;
      cell = body.replaceAll('""', '"');
      quoted = true;
      i = close;
    } else if (c === sep) end();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      end();
      if (cells.some((v) => v !== "")) records.push({ cells, line: start });
      cells = [];
      start = ++line;
    } else if (!quoted) cell += c;
  }
  end();
  if (cells.some((v) => v !== "")) records.push({ cells, line: start });
  if (!records.length) throw fail("data_format", { file, problem: "it's empty: it needs a header row", at: path });
  const [header, ...rows] = records;
  return { columns: header.cells, rows: rows.map((r) => r.cells), places: rows.map((r) => `line ${r.line}`) };
}

/** The index of the quote that closes a field opened before `from`, past doubled quotes; -1 when there's none. @param {string} text @param {number} from */
function findClose(text, from) {
  for (let i = from; i < text.length; i++) {
    if (text[i] !== '"') continue;
    if (text[i + 1] === '"') i++;
    else return i;
  }
  return -1;
}
