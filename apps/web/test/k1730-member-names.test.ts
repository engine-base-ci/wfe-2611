// K-1730：メンバーの顔ぶれか名前を変えた後に、覚えているメンバーの名前の並びを古い印にする決まり（lib/api/member-names.ts）。
//   動き（印だけ付ける・出ていない並びは口を呼ばない・次に使うとき 1 回読む）と、呼び忘れ・鍵の足し忘れが無い事を字で見る
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { MEMBER_NAME_KEYS, rereadMemberNames } from "../lib/api/member-names";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SOURCES = execFileSync("git", ["ls-files", "-z", "--", "apps/web"], { cwd: ROOT, encoding: "utf8" })
  .split("\0")
  .filter((f) => /^apps\/web\/(app|components|features|lib)\/.*\.tsx?$/.test(f) && !f.includes("/app/(dev)/"))
  .map((f) => ({ f: f.replace("apps/web/", ""), src: readFileSync(join(ROOT, f), "utf8") }));
const filesWith = (re: RegExp): string[] => SOURCES.filter(({ src }) => re.test(src)).map(({ f }) => f);

/** 顔ぶれか名前を変える口（契約の operationId） */
const WRITES = [
  "createInvitations",
  "removeMember",
  "suspendMember",
  "resumeMember",
  "deleteGuestGroup",
  "updateMe",
] as const;
/** 覚えずに毎回読む所（作る面：開くたびに listMembers を呼ぶ） */
const NOT_CACHED = ["features/F4/create-ticket/tickets-page.tsx"];

describe("K-1730 メンバーの名前の並びの読み直し", () => {
  it("K1730-UT-001 出ていない並びは印だけ付いて口を呼ばず、次に使うときに 1 回だけ読み直す", async () => {
    const qc = new QueryClient();
    let reads = 0;
    const queryKey = MEMBER_NAME_KEYS[0]!;
    const options = {
      queryKey,
      queryFn: () => Promise.resolve((reads += 1)),
      staleTime: Infinity,
      retry: false,
    };
    await qc.fetchQuery(options);
    await rereadMemberNames(qc);
    expect(reads).toBe(1);
    expect(qc.getQueryState(queryKey)?.isInvalidated).toBe(true);
    const observer = new QueryObserver(qc, options);
    const stop = observer.subscribe(() => undefined);
    await expect.poll(() => observer.getCurrentResult().data).toBe(2);
    stop();
    const again = new QueryObserver(qc, options).subscribe(() => undefined);
    expect(reads).toBe(2);
    again();
    qc.clear();
  });

  it("K1730-UT-002 メンバーのほかの覚えには触らない", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["list-names", "kinds"], []);
    for (const key of MEMBER_NAME_KEYS) qc.setQueryData(key, []);
    await rereadMemberNames(qc);
    expect(qc.getQueryState(["list-names", "kinds"])?.isInvalidated).toBe(false);
    for (const key of MEMBER_NAME_KEYS) expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    qc.clear();
  });

  it("K1730-UT-003 メンバーの一覧の口を読んで覚える所は、全部が決まりの鍵と、覚えの長さの上限を使う", () => {
    const readers = filesWith(/"listMembers"|\bapi\.list(?:<[^()]*>)?\(\s*"members"/);
    expect(readers).toContain("features/F7/saved/use-list-names.ts");
    const loose = readers.filter(
      (f) => !NOT_CACHED.includes(f) && !SOURCES.find((s) => s.f === f)!.src.includes("@/lib/api/member-names"),
    );
    expect(loose).toEqual([]);
    const endless = readers.filter(
      (f) => !NOT_CACHED.includes(f) && !/staleTime: MEMBER_NAMES_FRESH_MS/.test(SOURCES.find((s) => s.f === f)!.src),
    );
    expect(endless, "覚えの長さに上限が無い").toEqual([]);
  });

  it.each(WRITES)("K1730-UT-004 %s を呼ぶ所は、通ったら名前の並びを読み直させる", (op) => {
    const writers = filesWith(new RegExp(`(?:call\\(\\s*|:\\s*)"${op}"`));
    expect(writers.length, `${op} を呼ぶ所が拾えない`).toBeGreaterThan(0);
    const missing = writers.filter((f) => !/rereadMemberNames\(qc\)/.test(SOURCES.find((s) => s.f === f)!.src));
    expect(missing).toEqual([]);
  });
});
