// Đếm bốn chỉ số liên kết Git cho #302 (E4-F7-T1).
// Cách chạy: node scripts/git-evidence.mjs <sha-cuối-v1> <sha-cuối-v2>
// Cần `git` (đã fetch origin) và `gh` đã đăng nhập vào BTL-IT3180/gearloop.
import { execFileSync } from "node:child_process";

const [v1 = "v1.0.0", v2 = "origin/main"] = process.argv.slice(2);
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const gh = (args) => JSON.parse(run("gh", args));

const prs = gh(["pr", "list", "--state", "merged", "--limit", "1000", "--json",
  "number,headRefName,additions,deletions,closingIssuesReferences,mergeCommit,reviews,body"]);
const issues = new Set(gh(["issue", "list", "--state", "all", "--limit", "1000", "--json", "number"]).map((i) => i.number));
const prByMergeSha = new Map(prs.map((p) => [p.mergeCommit?.oid, p]));

// Nhánh "dạng số" theo quy ước development-workflow.md: <loại>/<số issue>-<mô tả>.
const NUMBERED_BRANCH = /^(feat|fix|docs|chore|test|ci|refactor)\/\d+-/;
const PR_SIZE_LIMIT = 300; // docs/guides/development-workflow.md:44
const issueRefs = (text) => [...new Set([...(text ?? "").matchAll(/#(\d+)/g)].map((m) => +m[1]).filter((n) => issues.has(n)))];

function commits(range) {
  return run("git", ["log", "--reverse", "--format=%H%x1f%cs%x1f%s%x1f%b%x1e", range])
    .split("\x1e").map((s) => s.trim()).filter(Boolean)
    .map((row) => {
      const [sha, date, subject, body] = row.split("\x1f");
      const pr = prByMergeSha.get(sha);
      const size = pr ? pr.additions + pr.deletions : null;
      return {
        sha: sha.slice(0, 7), date, subject, pr: pr?.number ?? null, branch: pr?.headRefName ?? null,
        commitIssues: issueRefs(`${subject}\n${body}`),
        prIssues: pr ? [...new Set([...issueRefs(pr.body), ...pr.closingIssuesReferences.map((i) => i.number)])] : [],
        numbered: pr ? NUMBERED_BRANCH.test(pr.headRefName) : false,
        size, big: size !== null && size > PR_SIZE_LIMIT, reviews: pr ? pr.reviews.length : null,
      };
    });
}

function report(label, rows) {
  const linked = rows.filter((r) => r.pr);
  const count = (fn) => linked.filter(fn).length;
  console.log(`\n### ${label}: ${rows.length} commit`);
  console.log(`- Commit liên kết PR: ${linked.length}/${rows.length}`);
  console.log(`- Issue trong commit message: ${count((r) => r.commitIssues.length)}/${linked.length}` +
    ` (tính thêm mô tả/closing của PR: ${count((r) => r.commitIssues.length || r.prIssues.length)}/${linked.length})`);
  console.log(`- Nhánh dạng số: ${count((r) => r.numbered)}/${linked.length}`);
  console.log(`- PR > ${PR_SIZE_LIMIT} dòng: ${count((r) => r.big)}/${linked.length}\n`);
  console.log("| SHA | Ngày | PR | Nhánh | Issue (commit) | Issue (PR) | +/− | Review |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of rows) {
    const list = (xs) => (xs.length ? xs.map((n) => `#${n}`).join(", ") : "—");
    console.log(`| \`${r.sha}\` | ${r.date} | ${r.pr ? `#${r.pr}` : "—"} | ${r.branch ? `\`${r.branch}\`` : "—"} | ` +
      `${list(r.commitIssues)} | ${list(r.prIssues)} | ${r.size ?? "—"}${r.big ? " ⚠" : ""} | ${r.reviews ?? "—"} |`);
  }
}

report(`v1 (\`${v1}\`)`, commits(v1));
report(`v2 (\`${v1}..${v2}\`)`, commits(`${v1}..${v2}`));
