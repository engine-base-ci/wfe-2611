// 道具が空の仕事は道具を使わない（K-1302・D-128.101・D-155.11）。
//   K-910（依頼を書く間に分身が聞く）・K-929（案の仕事）は tools を空の配列で積む。Bridge はそれを読み、
//   組み込みの道具（--tools ""）・本人の設定の MCP（--strict-mcp-config）・スキル（--disable-slash-commands）・
//   本人の CLAUDE.md・記憶・フック（--safe-mode）を外し、
//   ブラウザ・Kaname の道具・資料の置き場・聞かずに使える決まりを渡さずに起こす。tools が無い・中身がある仕事は今のまま。
//   道具なしの仕事は、毎回新しく作る中身の無い一時の場所（git の外）を作業の場所にして起こし、終わったら消す
//   （本人の作業の場所の道・git の名前を AI の前に置かない）。
//   001〜007 は buildArgs の返す引数を見る。008〜010 は作業の場所を書き出す小さな偽の CLI を runClaude で起こす
//   （本物の CLI の確かめは K-922 の PS2）
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DedicatedBrowser } from "../src/browser";
import type { KanameTools } from "../src/kaname-tools";
import { buildArgs, forgetClaude, runClaude, type Guard, type Job } from "../src/runner";

const base: Job = {
  job_id: "j-1302",
  prompt: "p",
  agent_session_id: null,
  conversation_id: null,
  permission_mode: "manual",
};
const TOOLS: KanameTools = {
  serverPath: "/tmp/kaname-tools-mcp.cjs",
  nodeBin: "/usr/bin/node",
  apiBase: "http://127.0.0.1:3011",
};
const DEDICATED: DedicatedBrowser = {
  cliPath: "/tmp/playwright-mcp/cli.js",
  nodeBin: "/usr/bin/node",
  profileDir: "/tmp/kaname-bridge/profile",
  outputDir: "/tmp/kaname-bridge/out",
};
const GUARD: Guard = { hookPath: "/tmp/kaname-guard.cjs", log: "/tmp/kaname-guard.log", nodeBin: "/usr/bin/node" };
const NO_TOOL_FLAGS = ["--tools", "--strict-mcp-config", "--disable-slash-commands", "--safe-mode"];
const GIVING = ["--chrome", "--mcp-config", "--add-dir", "--allowedTools"];

const count = (args: string[], v: string): number => args.filter((a) => a === v).length;
const after = (args: string[], flag: string, n = 1): string[] => {
  const i = args.indexOf(flag);
  return i < 0 ? [] : args.slice(i + 1, i + 1 + n);
};
const expectNoTools = (args: string[]): void => {
  expect(count(args, "--tools")).toBe(1);
  expect(after(args, "--tools")).toEqual([""]);
  expect(count(args, "--strict-mcp-config")).toBe(1);
  expect(count(args, "--disable-slash-commands")).toBe(1);
  expect(count(args, "--safe-mode")).toBe(1);
  expect(args, "--bare はログインを止めるので使わない").not.toContain("--bare");
  for (const f of GIVING) expect(args, `${f} を渡さない`).not.toContain(f);
};

describe("道具が空の仕事の起こし方（K-1302）", () => {
  it('K1302-BRG-001 tools が空の配列なら --tools ""・--strict-mcp-config・--disable-slash-commands・--safe-mode を付け、許可のモードは今のまま', () => {
    const args = buildArgs({ ...base, tools: [] });
    expectNoTools(args);
    expect(after(args, "--permission-mode")).toEqual(["manual"]);
  });

  it("K1302-BRG-002 ブラウザ・聞かずに使える決まり・Kaname の道具・専用のブラウザ・資料の置き場を付けても、道具なしの仕事には何も渡さない", () => {
    const chrome: Job = { ...base, browser: "chrome", allowed_tools: ["Read", "Bash(ls)"], tool_token: "tt" };
    const dedicated: Job = { ...base, browser: "dedicated", allowed_tools: ["Read", "Bash(ls)"], tool_token: "tt" };
    // 同じ形で tools が無ければ渡している（試験の組み立てが効いていることを先に見る）
    const chromeNow = buildArgs(chrome, ["/tmp/att"], null, TOOLS, null);
    expect(chromeNow).toContain("--chrome");
    expect(chromeNow).toContain("--mcp-config");
    expect(chromeNow).toContain("--add-dir");
    expect(chromeNow).toContain("--allowedTools");
    expect(buildArgs(dedicated, [], null, TOOLS, DEDICATED).join(" ")).toContain("mcp__playwright");

    for (const job of [chrome, dedicated]) {
      const args = buildArgs({ ...job, tools: [] }, ["/tmp/att"], null, TOOLS, DEDICATED);
      expectNoTools(args);
      const all = args.join("\n");
      for (const s of ["Read", "Bash(ls)", "mcp__kaname", "mcp__claude-in-chrome", "mcp__playwright", "/tmp/att"])
        expect(all, `${s} が引数に出ない`).not.toContain(s);
    }
  });

  it("K1302-BRG-003 可変長の --tools は後ろを飲み込まない：空の値のすぐ後ろは -- で始まる。モデル・考える強さ・続きは並びのまま", () => {
    const args = buildArgs({ ...base, tools: [], model: "sonnet", effort: "high", agent_session_id: "s-1" });
    expectNoTools(args);
    const next = args[args.indexOf("--tools") + 2];
    if (next !== undefined) expect(next.startsWith("--")).toBe(true);
    expect(after(args, "--model")).toEqual(["sonnet"]);
    expect(after(args, "--effort")).toEqual(["high"]);
    expect(after(args, "--resume")).toEqual(["s-1"]);
  });

  it("K1302-BRG-004 会話の仕事の形でも tools が空なら道具なし。会話の決まりは今のまま渡す", () => {
    const args = buildArgs({ ...base, conversation_id: "c-1", tools: [], tool_token: "tt" }, [], null, TOOLS, null);
    expectNoTools(args);
    expect(args).toContain("--append-system-prompt");
  });

  it("K1302-BRG-005 tools が null・欄なしの仕事は今のまま（道具なしの旗を付けず、Chrome と聞かずに使える決まりを渡す）", () => {
    const withNull = buildArgs({
      ...base,
      conversation_id: "c-1",
      browser: "chrome",
      allowed_tools: ["Read"],
      tools: null,
    });
    const noField: Job = { ...base, conversation_id: "c-1", browser: "chrome", allowed_tools: ["Read"] };
    expect("tools" in noField).toBe(false);
    const withoutField = buildArgs(noField);
    for (const args of [withNull, withoutField]) {
      for (const f of NO_TOOL_FLAGS) expect(args).not.toContain(f);
      expect(args).toContain("--chrome");
      expect(args.slice(args.indexOf("--allowedTools") + 1)).toEqual(["Read", "mcp__claude-in-chrome"]);
    }
    expect(withNull).toEqual(withoutField);
  });

  it("K1302-BRG-006 tools に中身がある仕事は今のまま（tools が null のときと引数がまったく同じ）", () => {
    const job: Job = { ...base, conversation_id: "c-1", allowed_tools: ["Edit"] };
    const filled = buildArgs({ ...job, tools: ["Read"] });
    for (const f of NO_TOOL_FLAGS) expect(filled).not.toContain(f);
    expect(filled.slice(filled.indexOf("--allowedTools") + 1)).toEqual(["Edit"]);
    expect(filled).toEqual(buildArgs({ ...job, tools: null }));
  });

  it("K1302-BRG-007 道具なしでも許可のモードと禁止の宛先の見張りは今のまま（道具は増えない）", () => {
    const blocked = [{ domain: "mizuhobank.co.jp", service: "みずほ銀行" }];
    const args = buildArgs({ ...base, tools: [], permission_mode: "bypassPermissions", blocked }, [], GUARD);
    expectNoTools(args);
    expect(after(args, "--permission-mode")).toEqual(["bypassPermissions"]);
    expect(args).toContain("--disallowedTools");
    expect(args).toContain("--settings");
    const now = buildArgs({ ...base, tools: null, permission_mode: "bypassPermissions", blocked }, [], GUARD);
    expect(after(args, "--disallowedTools", 2)).toEqual(after(now, "--disallowedTools", 2));
  });
});

// 作業の場所を書き出す偽の CLI：起きた場所を自分の隣の cwd.log に 1 行足し、init と、result の本文に { cwd, entries } を JSON で返す。
//   CWDFAIL を含めば result を出さずに 1 で終わる
const FAKE_DIR = mkdtempSync(join(tmpdir(), "k1302-fake-"));
const FAKE = join(FAKE_DIR, "fake-cwd-claude.mjs");
const FAKE_SRC = `#!/usr/bin/env node
import { appendFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
if (process.argv.includes("--version")) { console.log("2.1.331 (fake)"); process.exit(0); }
appendFileSync(fileURLToPath(new URL("./cwd.log", import.meta.url)), process.cwd() + "\\n");
const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
out({ type: "system", subtype: "init", session_id: "sess-k1302", args: process.argv.slice(2), mcp_servers: [] });
let rest = "";
process.stdin.on("data", (c) => {
  rest += c.toString();
  if (!rest.includes("\\n")) return;
  if (rest.includes("CWDFAIL")) process.exit(1);
  const text = JSON.stringify({ cwd: process.cwd(), entries: readdirSync(process.cwd()) });
  out({ type: "result", subtype: "success", is_error: false, result: text, session_id: "sess-k1302", num_turns: 1, usage: { input_tokens: 1, output_tokens: 1 } });
  process.exit(0);
});
`;
interface Seen {
  cwd: string;
  entries: string[];
}
const seenOf = async (job: Job): Promise<Seen> => {
  const f = await runClaude(job, {}, 20_000);
  expect(f.state).toBe("done");
  return JSON.parse(f.state === "done" ? f.result : "{}") as Seen;
};
/** その道か、その上のどこかに .git が在るか（git の作業の場所の中か） */
const inGit = (p: string): boolean => {
  for (let d = p; ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return true;
    if (dirname(d) === d) return false;
  }
};

describe("道具が空の仕事の作業の場所（K-1302）", () => {
  beforeAll(() => {
    writeFileSync(FAKE, FAKE_SRC);
    chmodSync(FAKE, 0o755);
    process.env["KANAME_CLAUDE_BIN"] = FAKE;
    forgetClaude();
  });
  afterAll(() => {
    delete process.env["KANAME_CLAUDE_BIN"];
    forgetClaude();
  });

  it("K1302-BRG-008 道具なしの仕事は、一時の置き場に毎回新しく作った中身の無い場所（git の外）で起き、終わったら消える", async () => {
    const a = await seenOf({ ...base, job_id: "j-a", tools: [] });
    const b = await seenOf({ ...base, job_id: "j-b", tools: [] });
    const root = realpathSync(tmpdir());
    for (const s of [a, b]) {
      expect(realpathSync(dirname(s.cwd))).toBe(root);
      expect(basename(s.cwd).startsWith("kaname-none-")).toBe(true);
      expect(s.entries).toEqual([]);
      expect(inGit(s.cwd)).toBe(false);
      expect(existsSync(s.cwd), "終わったら消える").toBe(false);
    }
    expect(a.cwd).not.toBe(b.cwd);
  });

  it("K1302-BRG-009 tools が null・中身がある仕事は今のまま Bridge の作業の場所で起き、一時の場所を作らない", async () => {
    const before = readdirSync(tmpdir()).filter((n) => n.startsWith("kaname-none-")).length;
    for (const tools of [null, ["Read"]]) {
      const s = await seenOf({ ...base, job_id: "j-now", conversation_id: "c-1", tools });
      expect(realpathSync(s.cwd)).toBe(realpathSync(process.cwd()));
    }
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith("kaname-none-")).length).toBe(before);
  });

  it("K1302-BRG-010 CLI が結果を出さずに落ちても、道具なしの仕事の一時の場所は消える（残さない）", async () => {
    const f = await runClaude({ ...base, job_id: "j-fail", prompt: "CWDFAIL", tools: [] }, {}, 20_000);
    expect(f.state).toBe("stopped");
    const runs = readFileSync(join(FAKE_DIR, "cwd.log"), "utf8").trim().split("\n");
    const last = runs[runs.length - 1] ?? "";
    expect(basename(last).startsWith("kaname-none-"), "落ちた回も一時の場所で起きた").toBe(true);
    expect(existsSync(last), "落ちても消える").toBe(false);
  });
});
