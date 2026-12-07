// K-1542「チケットの詳しい頁が、まだ走っている古い読み込みの答えで新しい中身を上書きする」の直しの試験（ブラウザ・口は使わない）。
//   行 ID（K1542-UN-…・K1542-SH-…）は 11_tickets/K-1542.md の行の表に 1 対 1 で結ぶ。
//   UN：読み直しの部品 fetchLatest（apps/web/lib/api/fetch-latest.ts・K-1542 が作る）を、本物の QueryClient と手で答えを出す読み込みで試す。
//     決め：呼ぶたびに新しく読む（同じ鍵の走っている読み込みに乗らない）。前から待っている呼び手も、いちばん後に始めた読み込みの答えを受け取る。
//     古い読み込みの答えは、後から来ても器（getQueryData）にも呼び手にも入らない。
//     ほかの読み直しに取り消された呼び手には CancelledError を返さない（新しい読み込みに乗り直す）。器から鍵が消えた（入り直しの client.clear）ときだけ
//     CancelledError を返す（前の fetchQuery と同じ・UN-007）。await を挟まず同じ鍵で 2 回呼ぶ（React の StrictMode の二度の実行）と読み込みは 1 回（UN-008）。
//   SH：apps/web の画面のコードに「staleTime: 0 の qc.fetchQuery」（走っている読み込みに乗る読み直し）が 0 件で、
//     K-1542 が替える 4 ファイルが fetchLatest を import する（字を読むだけ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { QueryClient, QueryObserver, isCancelledError } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { fetchLatest } from "@/lib/api/fetch-latest";

/** 手で答えを出す読み込み（呼ばれた順に 1 つずつ・どの順でも答えを出せる） */
function gate<T>() {
  const calls: { resolve: (v: T) => void; reject: (e: unknown) => void }[] = [];
  const fn = (): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      calls.push({ resolve, reject });
    });
  return { fn, calls };
}
/** 待っている約束が片付くまで回す（読み込みの中の then・catch を全部流す） */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
};
/** 約束の今の形（片付いたか・何で片付いたか）を見る */
function track<T>(p: Promise<T>) {
  const s: { done: boolean; value?: T; error?: unknown } = { done: false };
  p.then(
    (v) => {
      s.done = true;
      s.value = v;
    },
    (e: unknown) => {
      s.done = true;
      s.error = e;
    },
  );
  return s;
}
const KEY = ["k63", "ticket", "t-1"] as const;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

describe("K-1542 fetchLatest（古い読み込みの答えで新しい中身を上書きしない）", () => {
  it("K1542-UN-001 走っている読み込みが無いとき：1 回だけ読み、答えを返し、器に入れる", async () => {
    const qc = client();
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    expect(g.calls).toHaveLength(1);
    g.calls[0]!.resolve("v1");
    await flush();
    expect(a).toEqual({ done: true, value: "v1" });
    expect(qc.getQueryData(KEY)).toBe("v1");
  });

  it("K1542-UN-002 古い読み込み A が走っている間に呼ぶと新しく読み B を始め、B の後に A の答えが来ても、呼び手 2 つ・器・見張りはどれも B の答え", async () => {
    const qc = client();
    qc.setQueryData(KEY, "seed");
    const seen: unknown[] = [];
    const obs = new QueryObserver(qc, { queryKey: KEY, enabled: false });
    const off = obs.subscribe((r) => seen.push(r.data));
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    const b = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    expect(g.calls).toHaveLength(2);
    g.calls[1]!.resolve("new");
    await flush();
    g.calls[0]!.resolve("old");
    await flush();
    expect(a).toEqual({ done: true, value: "new" });
    expect(b).toEqual({ done: true, value: "new" });
    expect(qc.getQueryData(KEY)).toBe("new");
    expect(seen.at(-1)).toBe("new");
    expect(seen).not.toContain("old");
    off();
  });

  it("K1542-UN-003 古い A の答えが B より先に来ても器と呼び手に入らず（器は前の値のまま）、B の答えが来てから両方の呼び手が B の答えで片付く", async () => {
    const qc = client();
    qc.setQueryData(KEY, "seed");
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    const b = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    g.calls[0]!.resolve("old");
    await flush();
    expect(a.done).toBe(false);
    expect(b.done).toBe(false);
    expect(qc.getQueryData(KEY)).toBe("seed");
    g.calls[1]!.resolve("new");
    await flush();
    expect(a).toEqual({ done: true, value: "new" });
    expect(b).toEqual({ done: true, value: "new" });
    expect(qc.getQueryData(KEY)).toBe("new");
  });

  it("K1542-UN-004 いちばん後の読み込みが断られたら、呼び手 2 つはその誤り（CancelledError ではない）で片付き、器は前の値のまま。古い答えは後から来ても入らない", async () => {
    const qc = client();
    qc.setQueryData(KEY, "seed");
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    const b = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    const refused = Object.assign(new Error("E-AUTH-404"), { result: { ok: false, status: 404, code: "E-AUTH-404" } });
    g.calls[1]!.reject(refused);
    await flush();
    g.calls[0]!.resolve("old");
    await flush();
    expect(a).toEqual({ done: true, error: refused });
    expect(b).toEqual({ done: true, error: refused });
    expect(qc.getQueryData(KEY)).toBe("seed");
  });

  it("K1542-UN-005 続けて 3 回呼ぶと 3 回読み、前の 2 つの答えがどの順で後から来ても、3 つの呼び手と器は 3 回目の答え", async () => {
    const qc = client();
    qc.setQueryData(KEY, "seed");
    const g = gate<string>();
    const ps = [];
    for (let i = 0; i < 3; i += 1) {
      ps.push(track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn })));
      await flush();
    }
    expect(g.calls).toHaveLength(3);
    g.calls[2]!.resolve("third");
    await flush();
    g.calls[1]!.resolve("second");
    g.calls[0]!.resolve("first");
    await flush();
    for (const p of ps) expect(p).toEqual({ done: true, value: "third" });
    expect(qc.getQueryData(KEY)).toBe("third");
  });

  it("K1542-UN-006 守り：渡した設定を書き換えない・別の鍵の走っている読み込みは取り消さない・器に値が無い最初の読みでも新しく読む", async () => {
    const qc = client();
    const other = ["k62", "runs", "t-1"] as const;
    const go = gate<string>();
    const o = track(qc.fetchQuery({ queryKey: other, queryFn: go.fn, staleTime: 0 }));
    const g = gate<string>();
    const opts = { queryKey: KEY, queryFn: g.fn, retry: false as const };
    const frozen = JSON.stringify({ ...opts, queryFn: "fn" });
    const a = track(fetchLatest(qc, opts));
    await flush();
    const b = track(fetchLatest(qc, opts));
    await flush();
    expect(JSON.stringify({ ...opts, queryFn: "fn" })).toBe(frozen);
    expect(g.calls).toHaveLength(2);
    g.calls[1]!.resolve("new");
    g.calls[0]!.resolve("old");
    go.calls[0]!.resolve("runs");
    await flush();
    expect(a).toEqual({ done: true, value: "new" });
    expect(b).toEqual({ done: true, value: "new" });
    expect(o).toEqual({ done: true, value: "runs" });
    expect(qc.getQueryData(other)).toBe("runs");
  });

  it("K1542-UN-007 鍵が消えた（入り直しの 401 で client.clear）：読みの最中に器を空にすると、呼び手は乗り直さずに CancelledError で片付き、読み込みは 1 回のまま・器は空のまま", async () => {
    const qc = client();
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    expect(g.calls).toHaveLength(1);
    qc.clear();
    await flush();
    expect(a.done).toBe(true);
    expect(isCancelledError(a.error)).toBe(true);
    expect(g.calls).toHaveLength(1);
    g.calls[0]!.resolve("old");
    await flush();
    expect(g.calls).toHaveLength(1);
    expect(qc.getQueryData(KEY)).toBeUndefined();
  });

  it("K1542-UN-008 開いた時の二度の実行（React の StrictMode：await を挟まず同じ鍵で 2 回呼ぶ）：2 回目の取り消しは 1 回目の読みの前に済み、読み込みは 1 回・呼び手 2 つと器はその答え", async () => {
    const qc = client();
    const g = gate<string>();
    const a = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    const b = track(fetchLatest(qc, { queryKey: KEY, queryFn: g.fn }));
    await flush();
    expect(g.calls).toHaveLength(1);
    g.calls[0]!.resolve("v1");
    await flush();
    expect(a).toEqual({ done: true, value: "v1" });
    expect(b).toEqual({ done: true, value: "v1" });
    expect(qc.getQueryData(KEY)).toBe("v1");
  });
});

/** apps/web の画面のコード（試験・作り物・型の宣言を除く .ts・.tsx） */
const WEB = join(__dirname, "..");
const SRC_DIRS = ["app", "components", "features", "lib"] as const;
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      out.push(...sources(p));
    } else if (/\.tsx?$/.test(name) && !/\.(test|spec|d)\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
/** `.fetchQuery(` の呼び出しの引数の字（括弧の対を数えて閉じまで） */
function fetchQueryArgs(text: string): { line: number; args: string }[] {
  const out: { line: number; args: string }[] = [];
  const re = /\.fetchQuery\s*(<[^>]*>)?\s*\(/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    while (i < text.length && depth > 0) {
      const c = text[i];
      if (c === "(") depth += 1;
      else if (c === ")") depth -= 1;
      i += 1;
    }
    out.push({ line: text.slice(0, m.index).split("\n").length, args: text.slice(start, i - 1) });
  }
  return out;
}
/** 走っている読み込みに乗る読み直し（staleTime: 0 の fetchQuery）の場所 */
function staleZeroFetches(files: readonly string[]): string[] {
  const hits: string[] = [];
  for (const f of files) {
    for (const c of fetchQueryArgs(readFileSync(f, "utf8"))) {
      if (/\bstaleTime\s*:\s*0\b/.test(c.args)) hits.push(`${relative(WEB, f)}:${c.line}`);
    }
  }
  return hits;
}
/** K-1542 が fetchLatest に替える 4 ファイル（調べ：結果-fx2-組2.md と K-1542.md の「同じ形の所」） */
const OWN = [
  "features/F4/create-ticket/ticket-detail.tsx",
  "features/F4/versions/use-versions.ts",
  "features/F5/delegate/use-run.ts",
  "features/F5/dry-run/dry-run.tsx",
] as const;

describe("K-1542 画面のコードの形（字を読むだけ）", () => {
  it("K1542-SH-001 apps/web の画面のコード（app・components・features・lib）に staleTime: 0 の fetchQuery が 0 件（読んだファイルは 500 本以上で、4 ファイルを含む）", () => {
    const files = SRC_DIRS.flatMap((d) => sources(join(WEB, d)));
    expect(files.length).toBeGreaterThanOrEqual(500);
    for (const own of OWN) expect(files).toContain(join(WEB, own));
    expect(staleZeroFetches(files)).toEqual([]);
  });

  it("K1542-SH-002 4 ファイルが @/lib/api/fetch-latest から fetchLatest を import し、呼ぶ", () => {
    for (const own of OWN) {
      const text = readFileSync(join(WEB, own), "utf8");
      expect(text, own).toMatch(/import\s*\{[^}]*\bfetchLatest\b[^}]*\}\s*from\s*["']@\/lib\/api\/fetch-latest["']/);
      expect(text, own).toMatch(/\bfetchLatest\s*(<[^>]*>)?\s*\(/);
    }
  });

  it("K1542-SH-003 字の数え方：staleTime: 0 の fetchQuery を、型の引数つき・入れ子の括弧・複数行でも拾い、ほかの staleTime・fetchLatest は拾わない", () => {
    const text = [
      "const a = qc.fetchQuery({ queryKey: k(id), queryFn: () => read(id), retry: false, staleTime: 0 });",
      "const b = qc",
      "  .fetchQuery<Detail>({",
      "    queryKey: ticketKey(id),",
      "    queryFn: () => readTicket<Detail>(id),",
      "    staleTime: 0,",
      "  })",
      "  .then((d) => d);",
      "const c = qc.fetchQuery({ queryKey: ['me'], queryFn: me, staleTime: Infinity });",
      "const d = qc.fetchQuery({ queryKey: ['x'], queryFn: f, staleTime: 3_000 });",
      "const e = fetchLatest(qc, { queryKey: ['y'], queryFn: g, staleTime: 0 });",
    ].join("\n");
    expect(fetchQueryArgs(text).map((c) => c.line)).toEqual([1, 3, 9, 10]);
    const hits = fetchQueryArgs(text).filter((c) => /\bstaleTime\s*:\s*0\b/.test(c.args));
    expect(hits.map((c) => c.line)).toEqual([1, 3]);
  });
});
