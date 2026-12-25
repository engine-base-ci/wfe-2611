// K-1650：チケットの一覧（11_tickets の tickets.json・tickets.csv・一覧.md）を版に入れず、K-*.md からその場で作る形の試験。
// 見ること：一覧が版に入っていない・別々のチケットを足した 2 つの枝がぶつからない・同じ番号を足した 2 つの枝は今までどおり止まる・
//   手元に残った古い一覧を読まない・git の版からも同じ一覧を作れる。
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const LISTS = ["11_tickets/tickets.json", "11_tickets/tickets.csv", "11_tickets/一覧.md"] as const;

const git = (cwd: string, ...args: readonly string[]): string =>
  execFileSync(
    "git",
    [
      "-c",
      "core.quotePath=false",
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8" },
  );

const ticket = (id: string, title: string): string =>
  `---\nid: ${id}\ntitle: ${title}\ndecisions: [D-001]\naffects: []\n---\n\n## 目的\n\n目的\n`;

/** 本物の道具と .gitignore を持ち、チケット K-1 だけの小さな置き場 */
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "k1650-"));
  mkdirSync(join(dir, "scripts/tickets"), { recursive: true });
  mkdirSync(join(dir, "11_tickets"));
  mkdirSync(join(dir, "01_hearing"));
  for (const f of ["build_index.py", "ticket_rows.py"])
    cpSync(join(ROOT, "scripts/tickets", f), join(dir, "scripts/tickets", f));
  cpSync(join(ROOT, ".gitignore"), join(dir, ".gitignore"));
  writeFileSync(join(dir, "01_hearing/決定ログ_進行中.md"), "");
  writeFileSync(join(dir, "11_tickets/K-1.md"), ticket("K-1", "はじめ"));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
  return dir;
}

/** 枝を切ってチケットを 1 枚足し、一覧を作り直してから全部をコミットする（人がいつもする手順） */
function branchWithTicket(dir: string, branch: string, id: string, title: string): void {
  git(dir, "checkout", "-q", "-b", branch, "main");
  writeFileSync(join(dir, `11_tickets/${id}.md`), ticket(id, title));
  spawnSync("python3", ["scripts/tickets/build_index.py"], { cwd: dir });
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", `${id} feat: ${title}`);
}

const ids = (dir: string): string[] =>
  (
    JSON.parse(
      execFileSync("python3", ["scripts/tickets/build_index.py", "--json"], {
        cwd: dir,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      }),
    ) as { tickets: { id: string }[] }
  ).tickets.map((t) => t.id);

describe("K-1650 チケットの一覧は版に入れない", () => {
  it("K1650-CI-001 一覧の 3 つは版に入っていない・作っても版の変わりに出ない", () => {
    expect(git(ROOT, "ls-files", "--", ...LISTS).trim()).toBe("");
    for (const f of LISTS) expect(spawnSync("git", ["check-ignore", "-q", f], { cwd: ROOT }).status, f).toBe(0);
  });

  it("K1650-CI-002 別々のチケットを足した 2 つの枝は、ぶつからずに合わさり、一覧に両方が出る", () => {
    const dir = repo();
    branchWithTicket(dir, "a", "K-2", "枝 a");
    branchWithTicket(dir, "b", "K-3", "枝 b");
    git(dir, "checkout", "-q", "main");
    git(dir, "merge", "-q", "--no-ff", "--no-edit", "a");
    git(dir, "merge", "-q", "--no-ff", "--no-edit", "b");
    expect(ids(dir)).toEqual(["K-1", "K-2", "K-3"]);
  });

  it("K1650-CI-003 同じ番号を足した 2 つの枝は、合わせる時に止まる", () => {
    const dir = repo();
    branchWithTicket(dir, "a", "K-2", "枝 a");
    branchWithTicket(dir, "b", "K-2", "枝 b の別の仕事");
    const r = spawnSync("git", ["merge-tree", "--write-tree", "--name-only", "a", "b"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("11_tickets/K-2.md");
  });

  it("K1650-CI-004 手元に残った古い tickets.json は読まない・git の版からも同じ一覧を作る", () => {
    const dir = repo();
    writeFileSync(join(dir, "11_tickets/tickets.json"), '{"tickets":[{"id":"K-999"}]}');
    git(dir, "tag", "before");
    branchWithTicket(dir, "a", "K-2", "枝 a");
    const out = execFileSync(
      "python3",
      [
        "-c",
        "import sys,json; sys.path.insert(0,'scripts/tickets'); import ticket_rows as t; " +
          "i=lambda r:[x['id'] for x in r]; " +
          "print(json.dumps([i(t.read_json('11_tickets/tickets.json')['tickets']), i(t.rows_at('.','before')), t.rows_at('.','a')==t.build_index.load()]))",
      ],
      { cwd: dir, encoding: "utf8" },
    );
    expect(JSON.parse(out)).toEqual([["K-1", "K-2"], ["K-1"], true]);
  });

  it("K1650-CI-006 一覧をファイルで読む監査のために、段 A（spec_check.py）が始まりに一覧の 3 つを今の md から作る", () => {
    const dir = repo();
    mkdirSync(join(dir, "scripts/ci"));
    cpSync(join(ROOT, "scripts/ci/spec_check.py"), join(dir, "scripts/ci/spec_check.py"));
    writeFileSync(join(dir, "spec-dependencies.yaml"), "counters: []\nreferences: []\ndeprecated_terms: []\n");
    writeFileSync(join(dir, "11_tickets/tickets.json"), '{"tickets":[{"id":"K-999"}]}');
    spawnSync("python3", ["scripts/ci/spec_check.py", "--tier", "a"], { cwd: dir });
    const made = JSON.parse(readFileSync(join(dir, LISTS[0]), "utf8")) as { tickets: { id: string }[] };
    expect(made.tickets.map((t) => t.id)).toEqual(["K-1"]);
    for (const f of LISTS.slice(1)) expect(readFileSync(join(dir, f), "utf8"), f).toContain("K-1");
  });

  it("K1650-CI-005 本物のチケットの全部が、一覧にちょうど 1 回ずつ出る", () => {
    const files = git(ROOT, "ls-files", "--", "11_tickets/K-*.md")
      .split("\n")
      .filter((f) => /^11_tickets\/K-\d+\.md$/.test(f))
      .map((f) => /^id:\s*(\S+)/m.exec(readFileSync(join(ROOT, f), "utf8"))?.[1]);
    const got = ids(ROOT);
    expect(got.length).toBeGreaterThan(1000);
    expect([...got].sort()).toEqual([...files].sort());
    expect(new Set(got).size).toBe(got.length);
  });
});
