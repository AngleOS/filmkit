// UI coverage in site/ (AngleOS/design#89): site.yml's check job runs `angleos-ui coverage` against
// site/ui-coverage.baseline.json and hands the new raw, shadow and bypass elements to the ui-coverage-comment job, which
// keeps one PR comment with them (scripts/ui-coverage-comment.js, here against a fake GitHub).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { commentBody, main, MARKER } from "../scripts/ui-coverage-comment.js";

const NONE = "### UI coverage: new elements outside @angleos/ui\n\nNone in the changed lines.\n";
const SOME =
  "### UI coverage: new elements outside @angleos/ui\n\n1 in the changed lines.\n\n| File | Element | Bucket | Use |\n" +
  "|---|---|---|---|\n| `src/components/beat.tsx:12` | `<div>` | raw | VStack, HStack or Grid |\n";
/** @param {string} comment */
const env = (comment) => ({ COMMENT: comment, GITHUB_REPOSITORY: "AngleOS/filmkit" });

/**
 * A fake GitHub: the PR's comments, and every write made to it.
 * @param {{ id: number, body?: string, html_url: string }[]} comments
 */
function github(comments = []) {
  /** @type {{ method: string, path: string, body?: object }[]} */
  const writes = [];
  /** @type {import("../scripts/ui-coverage-comment.js").Call} */
  const call = async (method, path, body) => {
    if (method === "GET") {
      const page = Number(new URL(path, "https://x/").searchParams.get("page"));
      return comments.slice((page - 1) * 100, page * 100);
    }
    writes.push({ method, path, body });
    return { html_url: "https://github.com/AngleOS/filmkit/pull/9#issuecomment-2" };
  };
  return { call, writes };
}

test("a list with new elements is posted once, behind the marker", async () => {
  const gh = github([{ id: 1, body: "LGTM", html_url: "u1" }]);
  assert.match(await main("9", env(SOME), gh.call), /^commented /);
  assert.deepEqual(gh.writes, [
    { method: "POST", path: "repos/AngleOS/filmkit/issues/9/comments", body: { body: `${MARKER}\n${SOME.trim()}\n` } },
  ]);
});

test("no new elements and no earlier comment posts nothing", async () => {
  const gh = github();
  assert.match(await main("9", env(NONE), gh.call), /^no new elements/);
  assert.deepEqual(gh.writes, []);
});

test("an earlier comment is edited in place, so removing the elements clears the list", async () => {
  // Past the first page of comments, as on a long PR.
  const older = Array.from({ length: 100 }, (_, i) => ({ id: 100 + i, body: "note", html_url: "n" }));
  const gh = github([...older, { id: 7, body: commentBody(SOME).body ?? "", html_url: "u7" }]);
  assert.equal(await main("9", env(NONE), gh.call), "updated u7");
  assert.deepEqual(gh.writes, [
    { method: "PATCH", path: "repos/AngleOS/filmkit/issues/comments/7", body: { body: `${MARKER}\n${NONE.trim()}\n` } },
  ]);
});

test("an unchanged list writes nothing, and an empty output skips GitHub", async () => {
  const gh = github([{ id: 7, body: commentBody(SOME).body ?? "", html_url: "u7" }]);
  assert.equal(await main("9", env(SOME), gh.call), "unchanged: u7");
  assert.equal(await main("9", env(""), gh.call), "the check job listed nothing");
  assert.deepEqual(gh.writes, []);
});

// No YAML parser here (scripts/lint-workflows.js reads workflows by line too): each job's block, by its indentation.
test("site.yml measures coverage against the baseline and hands the list to the comment job", () => {
  const yml = readFileSync(new URL("../.github/workflows/site.yml", import.meta.url), "utf8");
  const job = (/** @type {string} */ name) => {
    const m = new RegExp(`^  ${name}:\\n((?:    .*\\n|\\s*\\n)+)`, "m").exec(yml);
    assert.ok(m, `site.yml has a ${name} job`);
    return m[1];
  };
  const check = job("check");
  // HEAD^1 is the PR's base only with the merge commit's parent fetched.
  assert.match(check, /actions\/checkout@\S+ # \S+\n\s+with:\n\s+fetch-depth: 2/);
  assert.match(check, /pnpm exec angleos-ui coverage /);
  assert.match(check, /--base HEAD\^1 --comment "\$RUNNER_TEMP\/ui-coverage-comment\.md"/);
  assert.match(check, /exit "\$status"/, "a drop below the baseline fails the job after the list is handed on");
  assert.match(check, /outputs:\n\s+ui-coverage: \$\{\{ steps\.ui-coverage\.outputs\.comment \}\}/);
  // The coverage step comes before the build and Lighthouse, so their failure never hides the list.
  assert.ok(check.indexOf("angleos-ui coverage") < check.indexOf("pnpm build"));

  const comment = job("ui-coverage-comment");
  assert.match(comment, /needs: \[check\]/);
  assert.match(comment, /if: .*!cancelled\(\)/, "commented when coverage fails the check too");
  assert.match(comment, /if: .*github\.event_name == 'pull_request'/);
  assert.match(comment, /permissions:\n\s+contents: read.*\n\s+pull-requests: write\n/, "contents: read, or checkout fails");
  assert.match(comment, /COMMENT: \$\{\{ needs\.check\.outputs\.ui-coverage \}\}/);
  assert.match(comment, /node scripts\/ui-coverage-comment\.js "\$PR"/);

  const { coverage } = JSON.parse(readFileSync(new URL("../site/ui-coverage.baseline.json", import.meta.url), "utf8"));
  assert.equal(typeof coverage, "number");
});
