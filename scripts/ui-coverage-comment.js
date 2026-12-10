// Keeps one comment on a pull request listing the new elements in site/ outside @angleos/ui (AngleOS/design#89): the
// list `angleos-ui coverage --comment` wrote in site.yml's check job, handed here as that job's output `ui-coverage`.
// The comment is posted once there is something to list and edited in place after that, so a later push that removes
// the elements says so instead of leaving a stale list. It never fails the run: coverage below
// site/ui-coverage.baseline.json does that, in the check job. A GitHub error (a fork's read-only token) is a warning.
//
//   COMMENT=… GH_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/ui-coverage-comment.js <pr number>
//
// After AngleOS/website's scripts/ui-coverage-comment.mjs (website#75), for this repo's one app.
import { pathToFileURL } from "node:url";

export const MARKER = "<!-- ui-coverage: scripts/ui-coverage-comment.js -->";
const NONE = "None in the changed lines.";

/**
 * @typedef {{ id: number, body?: string, html_url: string }} Comment
 * @typedef {(method: string, path: string, body?: object) => Promise<any>} Call
 */

/**
 * The comment for the check job's list, and whether it names any new element; no body when the job listed nothing.
 * @param {string | undefined} list
 * @returns {{ body: string | null, fresh: boolean }}
 */
export function commentBody(list) {
  const text = (list ?? "").trim();
  if (!text) return { body: null, fresh: false };
  return { body: `${MARKER}\n${text}\n`, fresh: !text.includes(NONE) };
}

/** @type {Call} */
async function api(method, path, body) {
  const res = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/**
 * The comment this script left on the PR before, if any.
 * @param {string | undefined} repo
 * @param {string} pr
 * @param {Call} call
 * @returns {Promise<Comment | null>}
 */
async function existing(repo, pr, call) {
  for (let page = 1; ; page++) {
    /** @type {Comment[]} */
    const batch = await call("GET", `repos/${repo}/issues/${pr}/comments?per_page=100&page=${page}`);
    const mine = batch.filter((c) => c.body?.startsWith(MARKER));
    if (mine.length) return mine[mine.length - 1];
    if (batch.length < 100) return null;
  }
}

/**
 * Posts, edits or leaves the comment; returns what it did.
 * @param {string} pr
 * @param {Record<string, string | undefined>} [env]
 * @param {Call} [call]
 */
export async function main(pr, env = process.env, call = api) {
  const repo = env.GITHUB_REPOSITORY;
  const { body, fresh } = commentBody(env.COMMENT);
  if (!body) return "the check job listed nothing";
  const old = await existing(repo, pr, call);
  if (old?.body === body) return `unchanged: ${old.html_url}`;
  if (old) {
    await call("PATCH", `repos/${repo}/issues/comments/${old.id}`, { body });
    return `updated ${old.html_url}`;
  }
  if (!fresh) return "no new elements outside @angleos/ui, and no earlier comment to update";
  const made = await call("POST", `repos/${repo}/issues/${pr}/comments`, { body });
  return `commented ${made.html_url}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await main(process.argv[2]));
  } catch (err) {
    console.log(`::warning::UI coverage comment not posted: ${err instanceof Error ? err.message : err}`);
  }
}
