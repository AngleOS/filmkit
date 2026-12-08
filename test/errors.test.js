import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOGUE, FilmkitError, RequirementError, describe, fail } from "../src/errors.js";

const FORMATS = ["16x9", "9x16", "1x1", "4x5"];

// HyperFrames 0.8.186's layout audit reads the flag on the text it would report, whatever its own docs say.
test("text_occluded puts data-layout-allow-occlusion on the covered text, where HyperFrames reads it", () => {
  assert.match(CATALOGUE.text_occluded.why, /data-layout-allow-occlusion on the covered text/);
});

test("the fix for a missing requirement is the install command for the OS", () => {
  assert.equal(describe("ffmpeg_missing", { platform: "darwin" }).fix, "brew install ffmpeg");
  assert.equal(describe("ffmpeg_missing", { platform: "linux" }).fix, "sudo apt install ffmpeg");
  assert.equal(describe("ffmpeg_missing", { platform: "freebsd" }).fix, "sudo apt install ffmpeg");
  assert.equal(describe("node_missing", { platform: "win32" }).fix, "winget install --id OpenJS.NodeJS.LTS -e");
});

test("a format from a setting names it", () => {
  assert.match(describe("unknown_format", { formats: ["21x9"], where: 'filmkit.json "formats"', known: FORMATS }).message, /^filmkit\.json "formats": there's no format called "21x9"\./);
});

test("fail makes the error to throw: a usage error exits 2, a missing requirement 3", () => {
  const usage = fail("no_film", { film: "launch", films: [] });
  assert.ok(usage instanceof FilmkitError && !(usage instanceof RequirementError));
  assert.deepEqual([usage.exit, usage.code, usage.fix], [2, "no_film", "filmkit new launch"]);
  assert.match(usage.message, /Films: none yet\./);
  const requirement = fail("ffmpeg_missing");
  assert.ok(requirement instanceof RequirementError);
  assert.equal(requirement.exit, 3);
});
