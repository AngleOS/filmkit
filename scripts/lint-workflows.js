// `npm run lint:workflows` (and ci.yml's guard job): every job in .github/workflows/ has its own `timeout-minutes` (a
// hung step otherwise holds a runner for GitHub's 6 h default; a job calling a reusable workflow can't set one), and
// every action is pinned to a 40-hex commit SHA with a `# <version>` comment, which Dependabot bumps together. Ported
// from the hub's tests/lint.py `workflow_problems()` (AngleOS/projects#727), which reads workflows by indentation
// rather than with a YAML parser; this keeps that, so the two flag the same lines. Exits 1 with one line per finding.
//
//   node scripts/lint-workflows.js [workflow.yml…]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USES = /^\s*(?:-\s+)?uses:\s*['"]?([^\s'"#]+)['"]?\s*(#.*)?$/;
const PINNED = /@[0-9a-f]{40}$/;

/**
 * `[indent, key]` of a `key:` mapping line, else null (blank, comment, list item, scalar continuation).
 * @param {string} line
 * @returns {[number, string] | null}
 */
function key(line) {
  const m = /^( *)(['"]?)([A-Za-z0-9_.-]+)\2:(\s|$)/.exec(line);
  return m ? [m[1].length, m[3]] : null;
}

/**
 * Jobs without `timeout-minutes`, and `uses:` not pinned to a commit SHA with a version comment, by line (1-based).
 * Local actions (`./…`) and `docker://` images aren't pinned by SHA.
 * @param {string} source a workflow's YAML
 * @returns {[number, string][]}
 */
export function workflowProblems(source) {
  const lines = source.split(/\r?\n/);
  /** @type {[number, string][]} */
  const out = [];
  lines.forEach((line, i) => {
    const m = USES.exec(line);
    if (!m || m[1].startsWith("./") || m[1].startsWith("docker://")) return;
    if (!PINNED.test(m[1])) out.push([i + 1, `\`${m[1]}\` is not pinned to a commit SHA (\`owner/repo@<sha> # vX.Y.Z\`)`]);
    else if (!/^#\s*\S/.test(m[2] ?? "")) out.push([i + 1, `\`${m[1]}\` has no \`# <version>\` comment for the SHA`]);
  });
  const top = lines.findIndex((l) => key(l)?.join() === "0,jobs");
  if (top >= 0) {
    /** @type {{ line: number, name: string, keys: Set<string> }[]} */
    const jobs = [];
    /** @type {number | undefined} */
    let jobIndent;
    /** @type {number | undefined} */
    let keyIndent;
    for (let i = top + 1; i < lines.length; i++) {
      const k = key(lines[i]);
      if (!k) continue;
      const [indent, name] = k;
      if (indent === 0) break; // the next top-level key ends `jobs:`
      jobIndent ??= indent;
      if (indent === jobIndent) {
        jobs.push({ line: i + 1, name, keys: new Set() });
        keyIndent = undefined;
      } else if (jobs.length && indent > jobIndent) {
        keyIndent ??= indent;
        if (indent === keyIndent) jobs[jobs.length - 1].keys.add(name);
      }
    }
    for (const { line, name, keys } of jobs) {
      if (!keys.has("timeout-minutes") && !keys.has("uses")) out.push([line, `job \`${name}\` has no timeout-minutes`]);
    }
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
}

/**
 * A repo's workflow files, sorted; none when it has no .github/workflows.
 * @param {string} root
 */
export function workflowFiles(root) {
  const dir = join(root, ".github", "workflows");
  try {
    return readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(dir, f));
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code === "ENOENT") return [];
    throw e;
  }
}

/**
 * `<file>:<line>: <problem>` for each finding in the files given.
 * @param {string[]} files
 */
export function lintWorkflows(files) {
  return files.flatMap((f) => workflowProblems(readFileSync(f, "utf8")).map(([line, msg]) => `${f}:${line}: ${msg}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  const found = lintWorkflows(files.length ? files : workflowFiles(fileURLToPath(new URL("..", import.meta.url))));
  for (const f of found) console.log(f);
  console.log(found.length ? `lint: ${found.length} problem(s)` : "lint: ok");
  process.exitCode = found.length ? 1 : 0;
}
