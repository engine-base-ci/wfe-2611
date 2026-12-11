// K-1512「自分の PC をつなぐの画面（v1.0.5）」の単体の試験（K1512-UT-001〜019・実装より先に積む）。
//   読むのは決まりの関数 apps/web/features/F3/connect-pc/usable.ts（React を読まない）と、口の番号 apps/web/lib/bridge-presence.ts の bridgeLocalBase、
//   CSP apps/web/lib/security-headers.ts の contentSecurityPolicy。日時は日本時間（UTC 05:02 → 14:02）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  compareOf,
  detailOf,
  devMetaText,
  devTargetOf,
  deviceOf,
  failStepOf,
  lostNow,
  lostText,
  pillOf,
  stepsOf,
  thisPcIdOf,
  thisPcKindOf,
  updateResultOf,
  updateStepsOf,
  usableOf,
  UPDATE_NO_ENDPOINT,
} from "@/features/F3/connect-pc/usable";
import type { Device } from "@/features/F3/connect-pc/devices";
import { DEV_PORT, LOCAL_UNREACHABLE, PROD_PORT, bridgeLocalBase } from "@/lib/bridge-presence";
import { contentSecurityPolicy } from "@/lib/security-headers";

const T = {
  verified: "2026-12-06T05:02:00Z", // 14:02
  verified2: "2026-12-06T05:18:00Z", // 14:18
  seen: "2026-12-06T05:20:00Z", // 14:20
  asked: "2026-12-06T05:17:00Z", // 14:17
  joined: "2026-12-06T01:00:00Z", // 12/06
};
const STEP_TEXTS = ["Bridge が返事をした", "この PC で自分の AI が動く", "確かめの仕事が 1 往復した"];

const dev = (o: Partial<Device> & Record<string, unknown> = {}): Device =>
  ({
    id: "d1",
    device_label: "高本の MacBook",
    state: "live",
    last_seen_at: T.seen,
    connected_at: T.joined,
    version: "1.0.5",
    usable: "ready",
    verified_at: T.verified,
    protocol: 6,
    probe: null,
    ...o,
  }) as Device;
const probe = (state: "checking" | "ready" | "failed", code: string | null = null, done: string | null = T.seen) => ({
  state,
  asked_at: T.asked,
  done_at: done,
  code,
  detail: null,
});

describe("usable の読みと札", () => {
  it("K1512-UT-001 usableOf：6 つの値はそのまま。無い・live・数・null は null（古い答え）", () => {
    for (const u of ["waiting", "checking", "ready", "failed", "lost", "old"] as const)
      expect(usableOf(dev({ usable: u }))).toBe(u);
    expect(usableOf(dev({ usable: undefined }))).toBeNull();
    expect(usableOf(dev({ usable: "live" }))).toBeNull();
    expect(usableOf(dev({ usable: 3 }))).toBeNull();
    expect(usableOf(dev({ usable: null }))).toBeNull();
  });

  it("K1512-UT-002 pillOf：usable 6 つの札と、usable が無いときの前の札 3 つ", () => {
    expect(pillOf(dev({ usable: "waiting" }))).toEqual({ tone: "neutral", text: "返事を待っています" });
    expect(pillOf(dev({ usable: "checking" }))).toEqual({ tone: "progress", text: "確かめています" });
    expect(pillOf(dev({ usable: "ready" }))).toEqual({ tone: "success", text: "使える" });
    expect(pillOf(dev({ usable: "failed" }))).toEqual({ tone: "danger", text: "使えない" });
    expect(pillOf(dev({ usable: "lost" }))).toEqual({ tone: "warning", text: "切れている" });
    expect(pillOf(dev({ usable: "old" }))).toEqual({ tone: "danger", text: "使えない" });
    expect(pillOf(dev({ usable: undefined, state: "live" }))).toEqual({ tone: "success", text: "つながっている" });
    expect(pillOf(dev({ usable: undefined, state: "asleep" }))).toEqual({ tone: "warning", text: "切れている" });
    expect(pillOf(dev({ usable: undefined, state: "waiting" }))).toEqual({
      tone: "neutral",
      text: "返事を待っています",
    });
  });
});

describe("行の補足", () => {
  it("K1512-UT-003 detailOf ready：確かめた時刻（日本時間）と Bridge の版。版が無ければ版を付けない", () => {
    expect(detailOf(dev(), { thisPc: false })).toBe("12/06 14:02 に確かめた ・ Bridge v1.0.5");
    expect(detailOf(dev({ version: null }), { thisPc: false })).toBe("12/06 14:02 に確かめた");
  });

  it("K1512-UT-004 detailOf checking：つなぎ直し／この PC の最初／ほかの PC の最初", () => {
    expect(detailOf(dev({ usable: "checking", probe: probe("checking", null, null) }), { thisPc: false })).toBe(
      "つなぎ直しています ・ Bridge v1.0.5",
    );
    expect(
      detailOf(dev({ usable: "checking", verified_at: null, probe: probe("checking", null, null) }), { thisPc: true }),
    ).toBe("この PC ・ Bridge v1.0.5");
    expect(
      detailOf(dev({ usable: "checking", verified_at: null, probe: probe("checking", null, null) }), { thisPc: false }),
    ).toBe("12/06 につないだ ・ Bridge v1.0.5");
  });

  it("K1512-UT-005 detailOf lost：最後に確かめた／最後に見えた／どちらも無い", () => {
    expect(detailOf(dev({ usable: "lost", state: "asleep", verified_at: T.verified2 }), { thisPc: false })).toBe(
      "最後に確かめた 12/06 14:18 ・ Bridge v1.0.5",
    );
    expect(detailOf(dev({ usable: "lost", state: "asleep", verified_at: null }), { thisPc: false })).toBe(
      "最後に見えた 12/06 14:20 ・ Bridge v1.0.5",
    );
    expect(
      detailOf(dev({ usable: "lost", state: "asleep", verified_at: null, last_seen_at: null }), { thisPc: false }),
    ).toBe("最後に見えた時刻はまだありません ・ Bridge v1.0.5");
  });

  it("K1512-UT-006 detailOf failed：終わった時刻、無ければ頼んだ時刻の確かめが通らなかった", () => {
    expect(detailOf(dev({ usable: "failed", probe: probe("failed", "E-CONN-021") }), { thisPc: false })).toBe(
      "12/06 14:20 の確かめが通らなかった ・ Bridge v1.0.5",
    );
    expect(detailOf(dev({ usable: "failed", probe: probe("failed", "E-CONN-022", null) }), { thisPc: false })).toBe(
      "12/06 14:17 の確かめが通らなかった ・ Bridge v1.0.5",
    );
  });
});

describe("1 往復の進み", () => {
  it("K1512-UT-007 stepsOf：checking は [済み・いま・まだ]・failed は [済み・通らなかった・まだ]。ほかは出さない", () => {
    const c = stepsOf(dev({ usable: "checking", probe: probe("checking", null, null) }))!;
    expect(c.map((s) => s.text)).toEqual(STEP_TEXTS);
    expect(c.map((s) => s.state)).toEqual(["done", "now", "todo"]);
    const f = stepsOf(dev({ usable: "failed", probe: probe("failed", "E-CONN-021") }))!;
    expect(f.map((s) => s.text)).toEqual(STEP_TEXTS);
    expect(f.map((s) => s.state)).toEqual(["done", "fail", "todo"]);
    expect(stepsOf(dev({ usable: "ready" }))).toBeNull();
    expect(stepsOf(dev({ usable: "lost", state: "asleep" }))).toBeNull();
    expect(stepsOf(dev({ usable: undefined }))).toBeNull();
    // この PC の行で /ping の verify が checking・ready（Bridge が確かめの AI を動かし始めた）なら 2 段目は済み（下絵 v105-app-checking・P27）
    const ck = dev({ usable: "checking", probe: probe("checking", null, null) });
    expect(stepsOf(ck, { verify: "checking" })!.map((s) => s.state)).toEqual(["done", "done", "now"]);
    expect(stepsOf(ck, { verify: "ready" })!.map((s) => s.state)).toEqual(["done", "done", "now"]);
    expect(stepsOf(ck, { verify: null })!.map((s) => s.state)).toEqual(["done", "now", "todo"]);
    expect(stepsOf(ck, { verify: "failed" })!.map((s) => s.state)).toEqual(["done", "now", "todo"]);
  });

  it("K1512-UT-018 failStepOf：時間の内に返らない（E-CONN-022）は 3 段目、ほかは 2 段目で通らなかった", () => {
    expect(failStepOf("E-CONN-022")).toBe(2);
    expect(failStepOf("E-CONN-021")).toBe(1);
    expect(failStepOf("E-CONN-010")).toBe(1);
    expect(failStepOf(null)).toBe(1);
    expect(stepsOf(dev({ usable: "failed", probe: probe("failed", "E-CONN-022") }))!.map((s) => s.state)).toEqual([
      "done",
      "done",
      "fail",
    ]);
  });
});

describe("見続けて切れた", () => {
  it("K1512-UT-008 lostNow：前の読みで lost でなかった行が lost になった時だけ", () => {
    const a = dev({ id: "a", usable: "ready" });
    const b = dev({ id: "b", usable: "checking" });
    const c = dev({ id: "c", usable: "lost", state: "asleep" });
    const e = dev({ id: "e", usable: "ready" });
    const lost = (d: Device) => ({ ...d, usable: "lost", state: "asleep" }) as Device;
    expect(lostNow(null, [lost(a)])).toEqual([]);
    const next = [lost(a), lost(b), c, dev({ id: "n", usable: "lost", state: "asleep" }), e];
    expect(lostNow([a, b, c, e], next).map((d) => d.id)).toEqual(["a", "b"]);
    expect(lostNow([a], [a])).toEqual([]);
    // 外した（一覧から行が無くなった）行は出さない：前に lost の行・前に ready の行
    expect(lostNow([lost(a)], [])).toEqual([]);
    expect(lostNow([a, e], [e])).toEqual([]);
  });

  it("K1512-UT-009 lostText：題は名前・本文は最後の知らせの時刻（日本時間）", () => {
    expect(lostText(dev({ usable: "lost", state: "asleep" }))).toEqual({
      title: "高本の MacBook と切れました",
      body: "14:20 から返事がありません。PC が眠ったか、Bridge が閉じたかもしれません。",
    });
  });

  it("K1512-UT-016 thisPcIdOf：/ping の device_id を先に、無ければ覚えた id", () => {
    expect(thisPcIdOf({ device_id: "p1" }, "r1")).toBe("p1");
    expect(thisPcIdOf(null, "r1")).toBe("r1");
    expect(thisPcIdOf({ device_id: null }, "r1")).toBe("r1");
    expect(thisPcIdOf(null, null)).toBeNull();
  });
});

describe("この PC の Bridge のカード", () => {
  const ping = (o: Record<string, unknown> = {}) => ({
    app: "kaname-bridge",
    version: "1.0.5",
    device_label: "高本の MacBook",
    connected: false,
    device_id: null,
    ...o,
  });
  const base = {
    where: "installed" as const,
    ping: ping(),
    compare: "same" as const,
    devices: [] as Device[],
    otherAccount: false,
    update: null,
    channel: "prod" as const,
    seen: true,
    thisId: null as string | null,
  };
  it("K1512-UT-010 thisPcKindOf：上から先に当たった物（つながっている → 別のアカウント → 置き換え中 → 失敗 → 壊れた → 古い → 開発用 → 同じ → 分からない）と closed", () => {
    expect(thisPcKindOf({ ...base, ping: ping({ connected: true, device_id: "d1" }), devices: [dev()] })).toBeNull();
    expect(thisPcKindOf({ ...base, compare: "old", otherAccount: true })).toBe("other-account");
    expect(thisPcKindOf({ ...base, compare: "old", update: { phase: "updating", steps: [], message: null } })).toBe(
      "updating",
    );
    expect(thisPcKindOf({ ...base, compare: "old", update: { phase: "failed", steps: [], message: "x" } })).toBe(
      "update-failed",
    );
    expect(thisPcKindOf({ ...base, ping: ping({ version: "" }) })).toBe("broken");
    expect(thisPcKindOf({ ...base, compare: "broken" })).toBe("broken");
    expect(thisPcKindOf({ ...base, compare: "old" })).toBe("old");
    expect(thisPcKindOf({ ...base, channel: "dev" })).toBe("dev");
    expect(thisPcKindOf(base)).toBe("same");
    expect(thisPcKindOf({ ...base, compare: "unknown" })).toBe("same-unknown");
    expect(thisPcKindOf({ ...base, compare: "newer" })).toBe("same-unknown");
    expect(thisPcKindOf({ ...base, where: "web", ping: null, seen: true })).toBe("closed");
    expect(thisPcKindOf({ ...base, where: "web", ping: null, seen: false })).toBeNull();
    // 覚えたこの PC の id が一覧に在る（切れた行が受け持つ）→ 閉じたカードは出さない
    expect(thisPcKindOf({ ...base, where: "web", ping: null, seen: true, thisId: "d1", devices: [dev()] })).toBeNull();
    expect(thisPcKindOf({ ...base, where: "app" })).toBeNull();
    // つないでいても、置き換え中・比べ old ならカードを出す（D-191.2）
    const linked = { ...base, ping: ping({ connected: true, device_id: "d1" }), devices: [dev()] };
    expect(thisPcKindOf({ ...linked, update: { phase: "updating", steps: [], message: null } })).toBe("updating");
    expect(thisPcKindOf({ ...linked, compare: "old" })).toBe("old");
    // P42：つないでいても壊れた Bridge（比べ broken）はカードを出す。つないでいて版が空（比べられない・unknown）はカードなし
    expect(thisPcKindOf({ ...linked, compare: "broken" })).toBe("broken");
    expect(
      thisPcKindOf({ ...linked, ping: ping({ connected: true, device_id: "d1", version: "" }), compare: "unknown" }),
    ).toBeNull();
    // 置き換えの 2 段目で Bridge が止まり /ping が届かない（where web）間も置き換え中のまま
    expect(
      thisPcKindOf({ ...base, where: "web", ping: null, update: { phase: "updating", steps: [], message: null } }),
    ).toBe("updating");
  });

  it("K1512-UT-017 compareOf：版の比べの答えの compare。配っていない・無い・知らない値は unknown", () => {
    expect(compareOf({ released: true, version: "1.0.5", compare: "old" })).toBe("old");
    expect(compareOf({ released: true, compare: "same" })).toBe("same");
    expect(compareOf({ released: true, compare: "newer" })).toBe("newer");
    expect(compareOf({ released: true, compare: "broken" })).toBe("broken");
    expect(compareOf({ released: false, compare: "unknown" })).toBe("unknown");
    expect(compareOf({ released: true, version: "1.0.5" })).toBe("unknown");
    expect(compareOf({ released: true, compare: "x" })).toBe("unknown");
    expect(compareOf(null)).toBe("unknown");
  });

  it("K1512-UT-011 deviceOf：Mac・Windows は OS で 1 つ、分からない（Linux・ChromeOS・触れる Mac）は unknown", () => {
    const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36";
    const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36";
    const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36";
    const CROS = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/131 Safari/537.36";
    expect(deviceOf({ userAgent: MAC, maxTouchPoints: 0 })).toBe("mac");
    expect(deviceOf({ userAgent: LINUX, platform: "macOS" })).toBe("mac");
    expect(deviceOf({ userAgent: WIN })).toBe("win");
    expect(deviceOf({ userAgent: LINUX, platform: "Windows" })).toBe("win");
    expect(deviceOf({ userAgent: LINUX })).toBe("unknown");
    expect(deviceOf({ userAgent: CROS })).toBe("unknown");
    expect(deviceOf({ userAgent: MAC, maxTouchPoints: 5 })).toBe("unknown");
  });
});

describe("置き換え", () => {
  const steps = (a: string, b: string) => [
    { text: "最新（v1.0.5）を受け取る", state: a },
    { text: "置き換えて開き直す", state: b },
  ];
  it("K1512-UT-014 updateStepsOf：Bridge の 2 段に画面の「つなぐ」「1 往復を確かめる」を足した 4 段", () => {
    const u = (a: string, b: string) => ({ phase: "updating" as const, steps: steps(a, b), message: null });
    const s1 = updateStepsOf(u("done", "now"), null);
    expect(s1.map((s) => s.text)).toEqual([
      "最新（v1.0.5）を受け取る",
      "置き換えて開き直す",
      "つなぐ",
      "1 往復を確かめる",
    ]);
    expect(s1.map((s) => s.state)).toEqual(["done", "now", "todo", "todo"]);
    expect(updateStepsOf(u("done", "done"), null).map((s) => s.state)).toEqual(["done", "done", "now", "todo"]);
    expect(
      updateStepsOf(u("done", "done"), dev({ usable: "checking", probe: probe("checking", null, null) })).map(
        (s) => s.state,
      ),
    ).toEqual(["done", "done", "done", "now"]);
    expect(
      updateStepsOf({ phase: "failed", steps: steps("done", "failed"), message: "x" }, null).map((s) => s.state),
    ).toEqual(["done", "fail", "todo", "todo"]);
  });

  it("K1512-UT-015 updateResultOf：この PC の口 POST /update の答えを画面の形に", () => {
    expect(updateResultOf({ status: 202, state: "updating", version: "1.0.5" })).toEqual({
      kind: "updating",
      message: null,
    });
    expect(updateResultOf({ status: 200, state: "latest" })).toEqual({ kind: "latest", message: null });
    expect(updateResultOf({ status: 409, reason: "other_account", message: "別" })).toEqual({
      kind: "other-account",
      message: "別",
    });
    expect(updateResultOf({ status: 409, reason: "blocked", message: "開発中の起動なので入れ替えません" })).toEqual({
      kind: "failed",
      message: "開発中の起動なので入れ替えません",
    });
    expect(updateResultOf({ status: 400, message: "コードが違います" })).toEqual({
      kind: "failed",
      message: "コードが違います",
    });
    expect(updateResultOf({ status: 502, message: "Kaname に届かない" })).toEqual({
      kind: "failed",
      message: "Kaname に届かない",
    });
    expect(updateResultOf({ status: 404 })).toEqual({ kind: "failed", message: UPDATE_NO_ENDPOINT });
    expect(UPDATE_NO_ENDPOINT).toBe("この PC の Bridge は古いので、画面から置き換えられません。手で入れ直してください");
    expect(updateResultOf({ status: 0, message: LOCAL_UNREACHABLE })).toEqual({
      kind: "failed",
      message: LOCAL_UNREACHABLE,
    });
  });
});

describe("開発用と本番の口（D-191.3）", () => {
  it("K1512-UT-012 bridgeLocalBase：本番 38617・開発用 38618", () => {
    expect(PROD_PORT).toBe(38617);
    expect(DEV_PORT).toBe(38618);
    expect(bridgeLocalBase("prod")).toBe("http://127.0.0.1:38617");
    expect(bridgeLocalBase("dev")).toBe("http://127.0.0.1:38618");
  });

  it("K1512-UT-013 CSP の connect-src は画面のチャンネルで決める：prod は 38617 だけ・dev は 38617 と 38618（next dev かでは決めない）", () => {
    const src = (dev: boolean, bridgeChannel?: "prod" | "dev") =>
      contentSecurityPolicy({
        nonce: "n",
        apiBase: "https://api.example.test",
        dev,
        ...(bridgeChannel ? { bridgeChannel } : {}),
      })
        .split("; ")
        .find((d) => d.startsWith("connect-src "))!;
    expect(src(false)).toContain("http://127.0.0.1:38617");
    expect(src(false)).not.toContain("38618");
    expect(src(true, "prod")).toContain("http://127.0.0.1:38617");
    expect(src(true, "prod")).not.toContain("38618");
    expect(src(false, "dev")).toContain("http://127.0.0.1:38617");
    expect(src(false, "dev")).toContain("http://127.0.0.1:38618");
  });

  it("K1512-UT-019 devTargetOf・devMetaText：開発用のカードの補足（つなぎ先は api_base の host:port・口は port、無ければ 38618）", () => {
    expect(devTargetOf({ api_base: "http://localhost:3000", port: 38618 })).toEqual({
      host: "localhost:3000",
      port: 38618,
    });
    expect(devTargetOf({ api_base: "https://api.kaname.example" })).toEqual({
      host: "api.kaname.example",
      port: 38618,
    });
    expect(devTargetOf({ api_base: null, port: 38618 })).toEqual({ host: null, port: 38618 });
    expect(devTargetOf({ api_base: "x", port: null })).toEqual({ host: null, port: 38618 });
    expect(devTargetOf(null)).toEqual({ host: null, port: 38618 });
    expect(devMetaText({ host: "localhost:3000", port: 38618 })).toBe(
      "つなぎ先 localhost:3000 ・ 口 38618 ・ 本番の Bridge（口 38617）には触りません",
    );
    expect(devMetaText({ host: null, port: 38618 })).toBe(
      "つなぎ先 分かりません ・ 口 38618 ・ 本番の Bridge（口 38617）には触りません",
    );
  });
});
