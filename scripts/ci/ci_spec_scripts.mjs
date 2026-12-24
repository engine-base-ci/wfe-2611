#!/usr/bin/env node
// K-1590：CI の 1 段目。統合の spec が execFileSync／spawnSync で呼ぶ検査の台本（design_gate・canvas_field_gate など）を、
//   spec の字から拾ってそのまま直接流す（ブラウザも画面も要らない・木の全体を見る検査なので、どこを変えても赤になりうる）。
// 赤にするのは、spec が終了コードで決めている命令が 0 以外で終わった時だけ。字から命令を決められない物・出力の中身で決める物は
//   名前を出すだけ（2 段目の統合の全部で流れる）。型の検査（tsc）は types の組が流すのでここでは流さない。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { localClosure } from "./ci_select/discover.mjs";
import { git, treeFiles } from "./ci_select/git.mjs";
import { extractSpecCommands, integrationSpecs } from "./ci_select/specs.mjs";

const isTsc = (c) => /(^|\/)tsc$/.test(c.bin) || c.args.some((a) => /(^|\/)tsc$/.test(a));

export function collect(root) {
  const files = treeFiles(root);
  const { specs } = integrationSpecs(root, files);
  const cache = new Map();
  const sources = new Set();
  for (const spec of specs) for (const p of localClosure(root, spec, cache)) sources.add(p);
  const byKey = new Map();
  const unresolved = [];
  for (const s of [...sources].sort()) {
    const found = extractSpecCommands(readFileSync(join(root, s), "utf8"), s);
    for (const u of found.unresolved) unresolved.push(u.reason);
    for (const c of found.commands) {
      const key = [c.cwd, c.bin, ...c.args, c.rootArgs.join(",")].join("\0");
      const had = byKey.get(key);
      if (had) byKey.set(key, { ...had, from: [...had.from, `${s}:${c.line}`], decisive: had.decisive || c.decisive });
      else byKey.set(key, { ...c, from: [`${s}:${c.line}`] });
    }
  }
  return { commands: [...byKey.values()], unresolved, specs: specs.length, sources: sources.size };
}

function main() {
  const root = resolve(git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim());
  const { commands, unresolved, specs, sources } = collect(root);
  console.log(`spec ${specs} 本・道具を含めて ${sources} ファイルから、命令 ${commands.length} 個を拾った`);
  if (commands.length === 0) {
    console.error("ci_spec_scripts: 命令を 1 つも拾えない（拾い方が spec の書き方に合っていない）");
    process.exit(2);
  }
  const red = [];
  for (const c of commands) {
    const name = `${c.bin} ${c.args.join(" ")}${c.cwd === "web" ? "（apps/web で）" : ""}`;
    if (isTsc(c)) {
      console.log(`略  ${name}（types の組が流す）`);
      continue;
    }
    const cwd = c.cwd === "root" ? root : join(root, "apps/web");
    const args = c.args.map((a, k) => (c.rootArgs.includes(k) ? join(root, a) : a));
    const t0 = Date.now();
    const r = spawnSync(c.bin, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const code = r.error ? `起こせない：${r.error.message}` : r.status;
    if (code === 0) console.log(`緑  ${name}  ${sec} 秒`);
    else if (c.decisive || r.error) {
      red.push(name);
      console.log(`::error::赤  ${name}（終了コード ${code}）← ${c.from.join("・")}`);
      console.log(`${r.stdout ?? ""}${r.stderr ?? ""}`.split("\n").slice(-40).join("\n"));
    } else console.log(`見るだけ  ${name}（終了コード ${code}・spec は出力の中身で決める。2 段目の統合で流れる）`);
  }
  for (const u of unresolved) console.log(`拾えない  ${u}（2 段目の統合で流れる）`);
  if (red.length > 0) {
    console.log(`赤 ${red.length} 個`);
    process.exit(1);
  }
  console.log("全部緑");
}

if (import.meta.url === `file://${process.argv[1]}`) main();
