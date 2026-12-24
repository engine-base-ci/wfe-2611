// K-1590 CI の 1 段目に流す試験を選ぶ：本線の参照の選び方と、変えたファイルの出し方（git だけを読む・書かない）。
import { spawnSync } from "node:child_process";

/** 既定で順に探す本線の参照（名指しが無いとき） */
export const BASE_CANDIDATES = ["ci3/main", "origin/main", "main"];

/** git を流して標準出力を返す。失敗は投げる（黙って空にしない） */
export function git(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} が ${r.status} で終わった：${(r.stderr ?? "").trim()}`);
  return r.stdout;
}

function revParse(root, ref) {
  const r = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd: root, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

/**
 * 本線の参照を決める：base（--base）→ env.KANAME_CHECK_BASE → BASE_CANDIDATES の順で実在する物。
 * 名指し（base か環境変数）の参照が無ければ投げる（黙って別の物に倒さない）。
 */
export function resolveBase({ root, base, env = process.env }) {
  const named = base ?? (env["KANAME_CHECK_BASE"] || undefined);
  const tried = named ? [named] : [...BASE_CANDIDATES];
  for (const ref of tried) {
    const sha = revParse(root, ref);
    if (!sha) continue;
    const mergeBase = git(root, ["merge-base", "HEAD", sha]).trim();
    return { ref, sha, mergeBase, tried };
  }
  const how = named ? `名指しの本線の参照 ${named} が無い` : `本線の参照が見つからない（${tried.join("・")}）`;
  throw new Error(`${how}。--base <ref> か KANAME_CHECK_BASE で渡す`);
}

/** -z で区切った name-status を読む（R/C は 2 つ目の道を使う） */
function parseNameStatus(out) {
  const parts = out.split("\0").filter((s) => s !== "");
  const rows = [];
  for (let i = 0; i < parts.length;) {
    const code = parts[i++];
    const letter = code[0];
    if (letter === "R" || letter === "C") {
      i++; // 前の道
      rows.push({ path: parts[i++], status: letter });
    } else {
      rows.push({ path: parts[i++], status: letter });
    }
  }
  return rows;
}

/**
 * 分かれ目（mergeBase）から今の作業の木までに変わったファイル：コミット済み＋まだコミットしていない変更（索引と作業の木）＋追跡していない新しいファイル。
 * 返す形：[{ path, status: "A"|"M"|"D"|"R"|"C"|"T"|"?" }]（道ごとに 1 つ・道の順）。作業の木の今の様子を優先する。
 */
export function changedFiles(root, mergeBase) {
  const byPath = new Map();
  // 分かれ目から作業の木まで（コミット済み・索引・作業の木を 1 回で）
  for (const row of parseNameStatus(git(root, ["diff", "--name-status", "-z", "-M", mergeBase, "--"]))) {
    byPath.set(row.path, row.status);
  }
  for (const p of git(root, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0")) {
    if (p !== "" && !byPath.has(p)) byPath.set(p, "?");
  }
  return [...byPath.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, status]) => ({ path, status }));
}

/** 分かれ目から作業の木までの差分の本文（足した・消した id を拾う用）。追跡していないファイルは中身を全部足した行として加える */
export function diffText(root, mergeBase, untracked, readFile) {
  const tracked = git(root, ["diff", "--unified=0", "--no-color", mergeBase, "--"]);
  const extra = untracked.map((p) => {
    const body = readFile(p);
    return `+++ b/${p}\n${body
      .split("\n")
      .map((l) => `+${l}`)
      .join("\n")}`;
  });
  return [tracked, ...extra].join("\n");
}

/** 木の追跡しているファイルと追跡していない新しいファイル（消したファイルは除く） */
export function treeFiles(root) {
  const tracked = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0");
  const deleted = new Set(git(root, ["ls-files", "-z", "--deleted"]).split("\0"));
  return [...new Set(tracked)].filter((p) => p !== "" && !deleted.has(p)).sort();
}
