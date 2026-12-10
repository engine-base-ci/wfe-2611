// K-1522 の画面の試験 2 本（k1522-run-card.spec.ts・k1522-run-card-more.spec.ts）が使う手助け（切る段で書いた・carry）。
//   カードは K-1519 の作り物の Claude（./mcp-card-host の openCard）で開く。カードの根は h.card（section[data-ps="v1.0.5"]・
//   aria-label は K-1519 の「Kaname のカード」）で、状態は根の data-card-state（下絵の id：run-before ほか）で見る（PM の決め P17 の改め）。
//   K-1519 の器に無い動き（ui/open-link・ui/request-display-mode を主が断る・ui/message と道具の答えを止めて好きな順に返す）は、
//   器を変えずに頁の側で先に受ける override（open の o.override）で作る（捕まえた要求も器の控え calls() に積む）。時間で待たない（D-191.16）。
//   override は開いた後に足すと作り物の Claude の聞き手が先に答えてしまう（v1.0.5-2 の赤）ので、頁の始まりの台本（addInitScript）で器より先に置く。
import { expect, type Locator, type Page } from "@playwright/test";
import { WEB, openCard, type CardHostHandle, type DisplayMode, type ToolResult } from "./mcp-card-host";
import { TICKET_ID, at } from "./k1522-run-fixture";

export { expect, WEB };
export const OPEN_URL = `${WEB}/tickets/${TICKET_ID}`;

export interface RunOpen {
  /** 時計の今（日本の時刻 "HH:MM" か "HH:MM:SS"・既定 10:45） */
  now?: string;
  /** iframe の幅（既定 700） */
  width?: number;
  theme?: "light" | "dark";
  platform?: "web" | "desktop" | "mobile";
  modes?: DisplayMode[];
  /** カードが tools/call した時の答え（名前ごとに順に返す・尽きたら呼び出しが落ちる＝K-1519 の HOST_CALL_FAILED） */
  calls?: Record<string, ToolResult[]>;
  /** ui/message の答え（{ isError: true } で Claude の側が断る） */
  message?: { isError?: boolean };
  /** 器に無い主の動き（断る・止める）。器の聞き手より先に置く */
  override?: Override;
}

const clocked = new WeakSet<Page>();

/** カード run を開く（入力 { ticket_id }・初めの道具の答え first〈null は送らない＝読み込み中〉） */
export async function open(page: Page, first: ToolResult | null, o: RunOpen = {}): Promise<CardHostHandle> {
  const time = new Date(at(o.now ?? "10:45"));
  if (clocked.has(page)) await page.clock.setSystemTime(time);
  else await page.clock.install({ time });
  clocked.add(page);
  // 同じ頁で開き直すたびに足す（始まりの台本は消せないので、一番新しい物だけが効く）
  await page.addInitScript(installOverride, { seq: ++overrideSeq, opt: o.override ?? {} });
  return openCard(page, "run", {
    toolInput: { ticket_id: TICKET_ID },
    toolResult: first,
    toolCalls: o.calls ?? {},
    width: o.width ?? 700,
    theme: o.theme ?? "light",
    platform: o.platform ?? "web",
    availableDisplayModes: o.modes ?? ["inline", "fullscreen"],
    messageResult: o.message ?? {},
  });
}

export const btn = (h: CardHostHandle, name: string) => h.card.getByRole("button", { name, exact: true });
export const buttons = (h: CardHostHandle) => h.card.getByRole("button");
export const val = (scope: Locator, name: string) =>
  scope.locator("dt", { hasText: new RegExp(`^${name}$`) }).locator("xpath=following-sibling::dd[1]");
export const steps = (scope: Locator) => scope.getByRole("list", { name: "進み" }).getByRole("listitem");
export const panel = (h: CardHostHandle) => h.card.getByRole("region", { name: "実行の記録" });
/** 状態（下絵の id）になるまで待つ */
export const stateIs = (h: CardHostHandle, id: string) => expect(h.card).toHaveAttribute("data-card-state", id);

/** 押せない（K-1519 の Act の off＝button の disabled 属性）。カードは主の iframe の中で手当ての門（HydrationGate・data-k-gate）を持たないので、
 *  apps/web/tests/_lib/hydrated.ts の expectDisabled（頁の門を待つ）は使えない。祖先の aria-disabled をたどらず、その button の disabled 属性だけを読む */
export const expectOff = (target: Locator) => expect(target).toHaveAttribute("disabled");

export async function stepStates(scope: Locator): Promise<string[]> {
  return steps(scope).evaluateAll((xs) => xs.map((x) => `${x.textContent}:${x.getAttribute("data-state")}`));
}
export const STEP_RUN = ["受け取る:done", "作る:now", "確かめる:next", "あなたの承認:next", "実行:next"];
export const STEP_DONE = ["受け取る:done", "作る:done", "確かめる:done", "あなたの承認:now", "実行:next"];

// ---- 控えの読み（K-1519 の calls(method) を名前ごとに） ----
export const tools = async (h: CardHostHandle) =>
  (await h.calls("tools/call")).map((c) => {
    const p = c.params as { name: string; arguments?: Record<string, unknown> };
    return { name: p.name, args: p.arguments ?? {} };
  });
export const messages = async (h: CardHostHandle) =>
  (await h.calls("ui/message")).map((c) => {
    const p = c.params as { content?: { type: string; text?: string }[] };
    return (p.content ?? []).map((x) => x.text ?? "").join("");
  });
export const links = async (h: CardHostHandle) =>
  (await h.calls("ui/open-link")).map((c) => (c.params as { url: string }).url);
export const modeRequests = async (h: CardHostHandle) =>
  (await h.calls("ui/request-display-mode")).map((c) => (c.params as { mode: string }).mode);
/** 道具と会話への送りの起きた順（"call:<名前>" と "message"） */
export const order = async (h: CardHostHandle) =>
  (await h.calls())
    .filter((c) => c.method === "tools/call" || c.method === "ui/message")
    .map((c) => (c.method === "ui/message" ? "message" : `call:${(c.params as { name: string }).name}`));

// ---- 器に無い主の動き（頁の側で先に受ける） ----
export interface Override {
  /** ui/open-link を JSON-RPC の誤りで断る */
  refuseLink?: boolean;
  /** ui/request-display-mode を断る（主が全画面を断った）。true／"error" は JSON-RPC の誤り、"keep" は誤りでなく
   *  今の形 { mode: "inline" } を返して全画面にしない（器 mcp-card-host.ts が断る時の形） */
  refuseMode?: boolean | "error" | "keep";
  /** ui/message の答えを止める（releaseMessage で 1 つずつ届いた答えを返す） */
  holdMessage?: boolean;
  /** この名前の tools/call の答えを止める（releaseTool で好きな順に答える） */
  holdTools?: string[];
}

let overrideSeq = 0;

/** 頁の始まりに置く台本（器の台本より先に走る）。主の頁（iframe の外）で message の聞き手を器より先に足し、
 *  断る・止める物は器に渡さない（stopImmediatePropagation）。同じ頁で開き直すと台本が重なるので、一番新しい seq の物だけが効く */
function installOverride(a: { seq: number; opt: Override }): void {
  if (window.top !== window) return; // カードの iframe の中では何もしない
  type Msg = { jsonrpc?: string; id?: number | string; method?: string; params?: unknown };
  const w = window as unknown as {
    __calls: { method: string; params: unknown }[];
    __held: { id: number | string | undefined; method: string; name: string | null }[];
    __overrideSeq?: number;
  };
  w.__overrideSeq = Math.max(w.__overrideSeq ?? 0, a.seq);
  w.__held = w.__held ?? [];
  const opt = a.opt;
  window.addEventListener(
    "message",
    (ev) => {
      if (w.__overrideSeq !== a.seq) return;
      const frame = document.getElementById("card") as HTMLIFrameElement | null;
      if (!frame || ev.source !== frame.contentWindow) return;
      const m = ev.data as Msg;
      if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return;
      const name = m.method === "tools/call" ? ((m.params as { name?: string }).name ?? null) : null;
      const refuse =
        (opt.refuseLink === true && m.method === "ui/open-link") ||
        (opt.refuseMode !== undefined && opt.refuseMode !== false && m.method === "ui/request-display-mode");
      const hold =
        (opt.holdMessage === true && m.method === "ui/message") ||
        (name !== null && (opt.holdTools ?? []).includes(name));
      if (!refuse && !hold) return;
      ev.stopImmediatePropagation();
      w.__calls.push({ method: m.method, params: m.params === undefined ? null : m.params });
      if (refuse && m.method === "ui/request-display-mode" && opt.refuseMode === "keep") {
        frame.contentWindow!.postMessage({ jsonrpc: "2.0", id: m.id, result: { mode: "inline" } }, "*");
        return;
      }
      if (refuse) {
        frame.contentWindow!.postMessage(
          { jsonrpc: "2.0", id: m.id, error: { code: -32000, message: "refused by host" } },
          "*",
        );
        return;
      }
      w.__held.push({ id: m.id, method: m.method, name });
    },
    true,
  );
}

/** 止めた ui/message に「届いた」を返す（古い順に 1 つ） */
export async function releaseMessage(h: CardHostHandle): Promise<void> {
  await h.page.evaluate(() => {
    const w = window as unknown as { __held: { id: unknown; method: string }[] };
    const i = w.__held.findIndex((x) => x.method === "ui/message");
    if (i < 0) throw new Error("止めた ui/message が無い");
    const [held] = w.__held.splice(i, 1);
    const frame = document.getElementById("card") as HTMLIFrameElement;
    frame.contentWindow!.postMessage({ jsonrpc: "2.0", id: held!.id, result: {} }, "*");
  });
}

/** 止めた tools/call（name の n 番目・0 から）に答えを返す */
export async function releaseTool(h: CardHostHandle, name: string, n: number, result: ToolResult): Promise<void> {
  await expect
    .poll(() =>
      h.page.evaluate(
        (nm) =>
          (window as unknown as { __held?: { name: string | null }[] }).__held?.filter((x) => x.name === nm).length ??
          0,
        name,
      ),
    )
    .toBeGreaterThan(n);
  await h.page.evaluate(
    ([nm, k, r]) => {
      const w = window as unknown as { __held: { id: unknown; name: string | null }[] };
      const mine = w.__held.filter((x) => x.name === nm);
      const held = mine[k as number]!;
      w.__held.splice(w.__held.indexOf(held), 1);
      const frame = document.getElementById("card") as HTMLIFrameElement;
      frame.contentWindow!.postMessage({ jsonrpc: "2.0", id: held.id, result: r }, "*");
    },
    [name, n, result] as const,
  );
}
