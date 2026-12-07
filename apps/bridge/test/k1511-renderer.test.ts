// K-1511「Bridge の窓（renderer）に、使えるかの状態と開発用の札を出す」の試験。行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   窓の台本（apps/bridge/src/renderer/renderer.ts・素の script）を、試験の中で作った小さな document と bridge の作り物の上で読み込んで動かす
//   （DOM の部品は入れない・getElementById が返す箱の textContent・innerHTML・hidden を見る）。見た目の土台（index.html の CSS）は字で見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "renderer", "index.html"), "utf8");
type Fn = (...a: unknown[]) => unknown;
interface Box {
  textContent: string;
  innerHTML: string;
  hidden: boolean;
  value: string;
  disabled: boolean;
  href: string;
  lastChild: { textContent: string };
  on: Record<string, Fn[]>;
  addEventListener: (t: string, fn: Fn) => void;
  focus: () => void;
}
const box = (): Box => {
  const b: Box = {
    textContent: "",
    innerHTML: "",
    hidden: false,
    value: "",
    disabled: false,
    href: "",
    lastChild: { textContent: "" },
    on: {},
    addEventListener: (t, fn) => void (b.on[t] ??= []).push(fn),
    focus: () => undefined,
  };
  return b;
};
type Status = { kind: "wait" | "ok" | "ng"; text: string };
interface State {
  connected: boolean;
  deviceLabel: string;
  apiBase: string;
  browser?: string;
  channel: "dev" | "prod";
  port: number;
  appName: string;
  status: Status;
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};
const g = globalThis as unknown as Record<string, unknown>;
afterEach(() => {
  delete g["document"];
  delete g["bridge"];
});

/** 窓を 1 回開く（台本を読み込み直す）。箱・状態の知らせを流す口・claim の答えを差せる */
async function openWindow(state: State, claim: unknown = { ok: true }) {
  const boxes = new Map<string, Box>();
  const doc = {
    title: "",
    getElementById: (id: string) => boxes.get(id) ?? (boxes.set(id, box()), boxes.get(id)!),
    querySelector: () => null,
  };
  let push: ((s: Status) => void) | null = null;
  g["document"] = doc;
  g["bridge"] = {
    state: async () => state,
    setBrowser: async () => ({ ok: true }),
    onBrowser: () => undefined,
    onStatus: (fn: (s: Status) => void) => void (push = fn),
    claim: async () => claim,
    check: async () => [],
    openKaname: async () => undefined,
    installClaude: async () => ({ ok: true, message: "" }),
    loginStart: async () => ({ ok: true, message: "" }),
    loginCode: async () => ({ ok: true, message: "" }),
    loginCancel: async () => ({ ok: true }),
    onInstallStep: () => undefined,
  };
  vi.resetModules();
  await import("../src/renderer/renderer");
  await flush();
  const el = (id: string) => doc.getElementById(id);
  return { doc, el, push: (s: Status) => push?.(s) };
}
const DEV: State = {
  connected: true,
  deviceLabel: "高本の MacBook",
  apiBase: "http://127.0.0.1:3011",
  channel: "dev",
  port: 38618,
  appName: "Kaname Bridge（開発用）",
  status: { kind: "wait", text: "使えるか確かめています（自分の AI で 1 往復）…" },
};
const PROD: State = {
  ...DEV,
  apiBase: "https://api.kaname.example",
  channel: "prod",
  port: 38617,
  appName: "Kaname Bridge",
  status: { kind: "ok", text: "使えます（自分の AI で 1 往復を確かめました）" },
};

describe("K-1511 Bridge の窓", () => {
  it("K1511-BRG-076 開いたとき：bridge.state() の status を #msg に class「msg <kind>」で出す（wait・ok・ng の 3 つとも）。前の「つながっています」は出さない", async () => {
    for (const s of [
      DEV.status,
      PROD.status,
      { kind: "ng" as const, text: "確かめが通りませんでした：自分の AI が動きませんでした" },
    ]) {
      const w = await openWindow({ ...DEV, status: s });
      expect(w.el("msg").innerHTML).toBe(`<div class="msg ${s.kind}">${s.text}</div>`);
      expect(w.el("msg").innerHTML).not.toContain("つながっています");
    }
  });

  it("K1511-BRG-077 状態が変わったとき：onStatus で届いた status に #msg を描き直す（確かめています → 使えます → 切れた）", async () => {
    const w = await openWindow(DEV);
    w.push({ kind: "ok", text: "使えます（自分の AI で 1 往復を確かめました）" });
    expect(w.el("msg").innerHTML).toBe('<div class="msg ok">使えます（自分の AI で 1 往復を確かめました）</div>');
    w.push({ kind: "ng", text: "この端末の接続は切れています。つなぎ直してください" });
    expect(w.el("msg").innerHTML).toBe('<div class="msg ng">この端末の接続は切れています。つなぎ直してください</div>');
  });

  it("K1511-BRG-078 開発用：#channel を出して「開発用」、窓の題（document.title）は「Kaname Bridge（開発用）」、足の行は「<PC の名前> ／ つなぎ先 <つなぎ先> ／ 口 38618」", async () => {
    const w = await openWindow(DEV);
    expect(w.el("channel").hidden).toBe(false);
    expect(w.el("channel").textContent).toBe("開発用");
    expect(w.doc.title).toBe("Kaname Bridge（開発用）");
    expect(w.el("foot").textContent).toBe("高本の MacBook ／ つなぎ先 http://127.0.0.1:3011 ／ 口 38618");
  });

  it("K1511-BRG-079 本番：#channel は隠し（hidden true）、題は「Kaname Bridge」、足の行の口は 38617", async () => {
    const w = await openWindow(PROD);
    expect(w.el("channel").hidden).toBe(true);
    expect(w.doc.title).toBe("Kaname Bridge");
    expect(w.el("foot").textContent).toBe("高本の MacBook ／ つなぎ先 https://api.kaname.example ／ 口 38617");
  });

  it("K1511-BRG-080 接続コードでつないだ直後：「つながりました」とは言わず、wait で「つなぎました。使えるか確かめています（自分の AI で 1 往復）…」。通らなければ ng で claim の文", async () => {
    const w = await openWindow({ ...DEV, connected: false });
    w.el("code").value = "knm-ab12";
    await w.el("go").on["click"]![0]!();
    await flush();
    expect(w.el("msg").innerHTML).toBe(
      '<div class="msg wait">つなぎました。使えるか確かめています（自分の AI で 1 往復）…</div>',
    );
    const n = await openWindow({ ...DEV, connected: false }, { ok: false, message: "その接続コードは使えません" });
    n.el("code").value = "knm-0000";
    await n.el("go").on["click"]![0]!();
    await flush();
    expect(n.el("msg").innerHTML).toBe('<div class="msg ng">その接続コードは使えません</div>');
  });

  it("K1511-BRG-075 守り（字をそのまま HTML にしない）：status・claim の文に < > & \" ' があれば &lt; &gt; &amp; &quot; &#39; にして #msg に入れる", async () => {
    const w = await openWindow({ ...DEV, status: { kind: "ng", text: `<img src=x onerror="a('b')">&` } });
    expect(w.el("msg").innerHTML).toBe(
      '<div class="msg ng">&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;</div>',
    );
    const n = await openWindow({ ...DEV, connected: false }, { ok: false, message: "<b>x</b>" });
    await n.el("go").on["click"]![0]!();
    await flush();
    expect(n.el("msg").innerHTML).toBe('<div class="msg ng">&lt;b&gt;x&lt;/b&gt;</div>');
  });

  it("K1511-BRG-081 見た目の土台：index.html に札 #channel（既定で hidden・字「開発用」）があり、.msg.wait は正本のトークン var(--st-progress-container) と var(--st-on-progress-container) で塗る", () => {
    expect(HTML).toMatch(/<span id="channel"[^>]*\shidden[^>]*>開発用<\/span>/);
    const wait = /\.msg\.wait\s*\{([^}]*)\}/.exec(HTML)?.[1] ?? "";
    expect(wait).toContain("var(--st-progress-container)");
    expect(wait).toContain("var(--st-on-progress-container)");
  });
});
