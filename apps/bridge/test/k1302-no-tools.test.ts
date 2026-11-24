// 道具が空の仕事は道具を使わない（K-1302・D-128.101・D-155.11）。
//   K-910（依頼を書く間に分身が聞く）・K-929（案の仕事）は tools を空の配列で積む。Bridge はそれを読み、
//   組み込みの道具（--tools ""）・本人の設定の MCP（--strict-mcp-config）・スキル（--disable-slash-commands）・
//   本人の CLAUDE.md・記憶・フック（--safe-mode）を外し、
//   ブラウザ・Kaname の道具・資料の置き場・聞かずに使える決まりを渡さずに起こす。tools が無い・中身がある仕事は今のまま。
//   起こさずに buildArgs の返す引数だけを見る（本物の CLI の確かめは K-922 の PS2）
import { describe, expect, it } from "vitest";
import type { DedicatedBrowser } from "../src/browser";
import type { KanameTools } from "../src/kaname-tools";
import { buildArgs, type Guard, type Job } from "../src/runner";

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
