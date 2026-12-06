// K-1519：Claude の中のカード（MCP Apps）の試験の土台＝作り物の Claude（host）。K-1520〜K-1523 のカードの試験も使う。
//   頁 http://mcp-card.test/ を網の手前で作り、束ねたカードの HTML（apps/mcp-ui/build/cards.generated.ts の CARD_HTML）を
//   sandbox の iframe（srcdoc・allow-scripts だけ＝Claude の台と同じく別の元）に入れる。頁の側が MCP Apps の host の役をして、
//   ui/initialize に hostContext（色・字の変数・明るい／暗い・表示の形・台）を答え、道具の入力と答えを送り、
//   カードから来た要求（ui/message・ui/open-link・ui/request-display-mode・tools/call・size-changed）を全部控えて決めた答えを返す。
//   答えは止めて置ける（tools/call は名前と答えを選んで返す・ui/message は古い順）・回ごとに替えられる（messageResults・linkResults）・
//   表示の切り替えを断れる（displayModeResult）。カードの葉は器の内側（window.__calls・__host）に手を入れず、ここに足す（土台は 1 つ・P17 の改め）。
//   仕様の正：@modelcontextprotocol/ext-apps 2.0.4 の spec.types（2026-01-26）。時間で待たない（控えと画面の印を待つ・D-191.16）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";

/** 束ねたカードの生成物（K-1519 の apps/mcp-ui/build/build.mjs が書く・CARD_HTML） */
export const CARDS_GENERATED = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../mcp-ui/build/cards.generated.ts",
);

export const HOST_ORIGIN = "http://mcp-card.test";
/** 道具の答えの _meta["kaname/web"]（K-1516 が付ける Kaname の画面の元）の作り物 */
export const WEB = "https://kaname.example";
export const WEB_META_KEY = "kaname/web";

export type CardName = "list" | "ticket" | "confirm" | "run" | "log";
export type DisplayMode = "inline" | "fullscreen" | "pip";

export interface ToolResult {
  content?: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
}

/** ui/message・ui/open-link への 1 回の答え：物はそのまま result で返す（isError 真＝Claude が断った）・"error" は JSON-RPC の誤り（-32000） */
export type HostAnswer = { isError?: boolean } | "error";

export interface HostCall {
  method: string;
  params: unknown;
}

export interface HostOptions {
  /** iframe の幅（px・既定 700＝会話の中の幅）。375 はモバイルの幅 */
  width?: number;
  theme?: "light" | "dark";
  platform?: "web" | "desktop" | "mobile";
  displayMode?: DisplayMode;
  /** 既定 ["inline", "fullscreen"] */
  availableDisplayModes?: DisplayMode[];
  /** Claude の CSS 変数（既定は theme に合わせて CLAUDE_LIGHT か CLAUDE_DARK） */
  variables?: Record<string, string>;
  /** 初めに送る道具の入力（null・無し＝送らない） */
  toolInput?: Record<string, unknown> | null;
  /** 初めに送る道具の答え（null・無し＝送らない＝読み込み中のまま） */
  toolResult?: ToolResult | null;
  /** カードが tools/call した時の答え（道具の名前ごとに順に返す。尽きたら JSON-RPC の誤り -32603） */
  toolCalls?: Record<string, ToolResult[]>;
  /** 真なら tools/call の答えを止めて置き、releaseToolCall(name?, result?) で 1 つずつ返す */
  holdToolCalls?: boolean;
  /** ui/message の答え（既定 {}＝届いた）。messageResults が尽きた後もこれ */
  messageResult?: HostAnswer;
  /** ui/message の回ごとの答え（1 回目から順に使い、尽きたら messageResult）。例：[{ isError: true }] で 1 回目だけ断る */
  messageResults?: HostAnswer[];
  /** 真なら ui/message の答えを止めて置き、releaseMessage(result?) で古い順に 1 つずつ返す（送る間の形を見る） */
  holdMessages?: boolean;
  /** ui/open-link の答え（既定 {}＝開いた。isError 真＝Claude が開かない）。linkResults が尽きた後もこれ */
  linkResult?: HostAnswer;
  /** ui/open-link の回ごとの答え（1 回目から順に使い、尽きたら linkResult） */
  linkResults?: HostAnswer[];
  /** ui/request-display-mode の答え方：既定 "grant"（使える形なら替えて host-context-changed も送る・使えない形は今の形を返す）／
   *  "keep"＝誤りでなく今の形を返して替えない（Claude が断った）／"error"＝JSON-RPC の誤り */
  displayModeResult?: "grant" | "keep" | "error";
  /** 主から来た道具の名前（ui/initialize の hostContext.toolInfo = { tool: { name, inputSchema } } に入れる・無ければ toolInfo を付けない）。CardState.tool の元（決め P22） */
  toolName?: string | null;
  /** 偽なら ui/initialize に答えない（つながらない Claude）。"error" なら JSON-RPC の誤りで答える（つなぎに失敗） */
  handshake?: boolean | "error";
}

/** Claude の明るい変数（公式 design-guidelines の値・下絵 v105-claude-cards の frame.css と同じ） */
export const CLAUDE_LIGHT: Readonly<Record<string, string>> = {
  "--color-background-primary": "#ffffff",
  "--color-background-secondary": "#f5f4ed",
  "--color-background-inverse": "#141413",
  "--color-text-primary": "#141413",
  "--color-text-secondary": "#3d3d3a",
  "--color-text-tertiary": "#73726c",
  "--color-text-inverse": "#ffffff",
  "--color-text-danger": "#7f2c28",
  "--color-text-success": "#265b19",
  "--color-border-primary": "rgb(31 30 29 / 0.4)",
  "--color-border-tertiary": "rgb(31 30 29 / 0.15)",
  "--font-sans": '"Anthropic Sans", sans-serif',
  "--font-text-sm-size": "14px",
  "--font-text-xs-size": "12px",
  "--font-heading-md-size": "16px",
  "--border-radius-md": "8px",
  "--border-radius-lg": "10px",
};
/** Claude の暗い変数 */
export const CLAUDE_DARK: Readonly<Record<string, string>> = {
  ...CLAUDE_LIGHT,
  "--color-background-primary": "#30302e",
  "--color-background-secondary": "#262624",
  "--color-background-inverse": "#faf9f5",
  "--color-text-primary": "#faf9f5",
  "--color-text-secondary": "#c2c0b6",
  "--color-text-tertiary": "#9c9a92",
  "--color-text-inverse": "#141413",
  "--color-text-danger": "#ee8884",
  "--color-text-success": "#7ab948",
  "--color-border-primary": "rgb(222 220 209 / 0.4)",
  "--color-border-tertiary": "rgb(222 220 209 / 0.15)",
};

/** 道具の成功の答え（K-1516 の toResult の形：structuredContent＝口の体・本文はその JSON・_meta に Kaname の画面の元） */
export const okResult = (body: Record<string, unknown>, web: string | null = WEB): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
  structuredContent: body,
  ...(web === null ? {} : { _meta: { [WEB_META_KEY]: web } }),
});

/** 道具の断りの答え（K-1516 の toResult の形：isError・structuredContent { status, code }・決めた文） */
export const errResult = (status: number, code: string | null, text: string, web: string | null = WEB): ToolResult => ({
  content: [{ type: "text", text }],
  structuredContent: { status, code },
  isError: true,
  ...(web === null ? {} : { _meta: { [WEB_META_KEY]: web } }),
});

export interface CardHostHandle {
  page: Page;
  frame: FrameLocator;
  /** カードの根（data-ps="v1.0.5" の section） */
  card: Locator;
  /** 控えた要求（method を渡せばその物だけ・来た順） */
  calls(method?: string): Promise<HostCall[]>;
  /** 控えの数が n になるまで待つ（時間でなく控えを待つ） */
  waitCalls(method: string, n: number): Promise<HostCall[]>;
  sendToolInput(args: Record<string, unknown>): Promise<void>;
  sendToolResult(r: ToolResult): Promise<void>;
  cancelTool(reason?: string): Promise<void>;
  setContext(partial: Record<string, unknown>): Promise<void>;
  /** 止めて置いた tools/call を 1 つ返す。name を渡せばその名前の一番古い物（無ければ一番古い物）。
   *  result を渡せばその答えを、無ければ名前ごとの列 toolCalls の次の答え（尽きたら JSON-RPC の誤り -32603）を返す */
  releaseToolCall(name?: string, result?: ToolResult): Promise<void>;
  /** 止めて置いた ui/message に古い順に 1 つ答える（result が無ければ messageResults → messageResult の次の答え） */
  releaseMessage(result?: HostAnswer): Promise<void>;
  /** iframe の高さ（px・size-changed で合わせた値） */
  frameHeight(): Promise<number>;
}

interface ResolvedOptions {
  width: number;
  theme: "light" | "dark";
  platform: "web" | "desktop" | "mobile";
  displayMode: DisplayMode;
  availableDisplayModes: DisplayMode[];
  variables: Record<string, string>;
  toolInput: Record<string, unknown> | null;
  toolResult: ToolResult | null;
  toolCalls: Record<string, ToolResult[]>;
  holdToolCalls: boolean;
  messageResult: HostAnswer;
  messageResults: HostAnswer[];
  holdMessages: boolean;
  linkResult: HostAnswer;
  linkResults: HostAnswer[];
  displayModeResult: "grant" | "keep" | "error";
  toolName: string | null;
  handshake: boolean | "error";
}

/** <script> の中に置く JSON（"</script" で閉じないよう < を \u003c に） */
const inScript = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const hostHtml = (
  card: string,
  o: ResolvedOptions,
) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>作り物の Claude</title>
<style>body{margin:16px;background:#f0eee6}iframe{display:block;border:0;width:${o.width}px;height:80px}</style></head>
<body><iframe id="card" sandbox="allow-scripts" title="Kaname のカード"></iframe>
<script>
(() => {
  const O = ${inScript(o)};
  const frame = document.getElementById("card");
  const calls = [];
  const queues = JSON.parse(JSON.stringify(O.toolCalls));
  const held = [];
  const heldMessages = [];
  const messageQueue = O.messageResults.slice();
  const linkQueue = O.linkResults.slice();
  let ctx = {
    theme: O.theme,
    displayMode: O.displayMode,
    availableDisplayModes: O.availableDisplayModes,
    platform: O.platform,
    locale: "ja-JP",
    styles: { variables: O.variables },
    containerDimensions: { width: O.width, maxHeight: 6000 },
  };
  if (O.toolName) ctx.toolInfo = { tool: { name: O.toolName, inputSchema: { type: "object" } } };
  const post = (m) => frame.contentWindow.postMessage(Object.assign({ jsonrpc: "2.0" }, m), "*");
  const answer = (id, result) => post({ id, result });
  const fail = (id, code, message) => post({ id, error: { code, message } });
  const notify = (method, params) => post({ method, params });
  const reply = (id, a) => (a === "error" ? fail(id, -32000, "refused by host") : answer(id, a));
  const nextMessage = () => (messageQueue.length > 0 ? messageQueue.shift() : O.messageResult);
  const nextLink = () => (linkQueue.length > 0 ? linkQueue.shift() : O.linkResult);
  const answerTool = (id, name) => {
    const q = queues[name] || [];
    if (q.length === 0) return fail(id, -32603, "no answer for " + name);
    answer(id, q.shift());
  };
  window.__calls = calls;
  window.__host = {
    toolInput: (a) => notify("ui/notifications/tool-input", { arguments: a }),
    toolResult: (r) => notify("ui/notifications/tool-result", r),
    cancel: (reason) => notify("ui/notifications/tool-cancelled", reason ? { reason } : {}),
    context: (p) => { ctx = Object.assign({}, ctx, p); notify("ui/notifications/host-context-changed", p); },
    release: (a) => {
      const want = a && a.name;
      let i = want ? held.findIndex((x) => x.name === want) : 0;
      if (i < 0) i = 0;
      const h = held.splice(i, 1)[0];
      if (!h) return;
      if (a && a.result) return answer(h.id, a.result);
      answerTool(h.id, h.name);
    },
    releaseMessage: (r) => {
      const h = heldMessages.shift();
      if (h) reply(h.id, r === undefined || r === null ? nextMessage() : r);
    },
  };
  window.addEventListener("message", (ev) => {
    if (ev.source !== frame.contentWindow) return;
    const m = ev.data;
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return;
    calls.push({ method: m.method, params: m.params === undefined ? null : m.params });
    switch (m.method) {
      case "ui/initialize":
        if (O.handshake === false) return;
        if (O.handshake === "error") return fail(m.id, -32603, "host failed");
        return answer(m.id, {
          protocolVersion: m.params.protocolVersion,
          hostInfo: { name: "claude-fake", version: "1.0.0" },
          hostCapabilities: { openLinks: {}, serverTools: {}, serverResources: {}, logging: {}, message: { text: {} } },
          hostContext: ctx,
        });
      case "ui/notifications/initialized":
        if (O.toolInput) window.__host.toolInput(O.toolInput);
        if (O.toolResult) window.__host.toolResult(O.toolResult);
        return;
      case "ui/notifications/size-changed":
        if (m.params && typeof m.params.height === "number") frame.style.height = m.params.height + "px";
        return;
      case "tools/call":
        if (O.holdToolCalls) return void held.push({ id: m.id, name: m.params.name });
        return answerTool(m.id, m.params.name);
      case "ui/message":
        if (O.holdMessages) return void heldMessages.push({ id: m.id });
        return reply(m.id, nextMessage());
      case "ui/open-link":
        return reply(m.id, nextLink());
      case "ui/request-display-mode": {
        if (O.displayModeResult === "error") return fail(m.id, -32000, "refused by host");
        if (O.displayModeResult === "keep") return answer(m.id, { mode: ctx.displayMode });
        const want = m.params && m.params.mode;
        if (!O.availableDisplayModes.includes(want)) return answer(m.id, { mode: ctx.displayMode });
        answer(m.id, { mode: want });
        return window.__host.context({ displayMode: want });
      }
      case "ui/update-model-context":
      case "ping":
        return answer(m.id, {});
      default:
        if (m.id !== undefined) fail(m.id, -32601, "Method not found");
    }
  });
  frame.srcdoc = ${inScript(card)};
})();
</script></body></html>`;

const htmlCache = new Map<CardName, string | null>();

/** 束ねた生成物の CARD_HTML[name]（無ければ null）。生成物は TS なので、型を剥がす node の子で読む（試験の本体で呼ぶ・切る段では生成物がまだ無い） */
export function cardHtml(name: CardName): string | null {
  if (htmlCache.has(name)) return htmlCache.get(name) ?? null;
  if (!existsSync(CARDS_GENERATED)) return null;
  const href = pathToFileURL(CARDS_GENERATED).href;
  const out = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "-e",
      `const m = await import(${JSON.stringify(href)}); process.stdout.write(JSON.stringify(m.CARD_HTML[${JSON.stringify(name)}] ?? null));`,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
  );
  const html = JSON.parse(out) as string | null;
  htmlCache.set(name, html);
  return html;
}

/** カードを作り物の Claude の中で開く。カードの HTML は束ねた生成物（CARD_HTML）だけを使う（無ければ赤） */
export async function openCard(page: Page, name: CardName, opts: HostOptions = {}): Promise<CardHostHandle> {
  const card = cardHtml(name);
  expect(card, `カード ${name} の HTML が束ねた生成物（apps/mcp-ui/build/cards.generated.ts）に在る`).toBeTruthy();
  const theme = opts.theme ?? "light";
  const o: ResolvedOptions = {
    width: opts.width ?? 700,
    theme,
    platform: opts.platform ?? "web",
    displayMode: opts.displayMode ?? "inline",
    availableDisplayModes: opts.availableDisplayModes ?? ["inline", "fullscreen"],
    variables: opts.variables ?? { ...(theme === "dark" ? CLAUDE_DARK : CLAUDE_LIGHT) },
    toolInput: opts.toolInput ?? null,
    toolResult: opts.toolResult ?? null,
    toolCalls: opts.toolCalls ?? {},
    holdToolCalls: opts.holdToolCalls ?? false,
    messageResult: opts.messageResult ?? {},
    messageResults: opts.messageResults ?? [],
    holdMessages: opts.holdMessages ?? false,
    linkResult: opts.linkResult ?? {},
    linkResults: opts.linkResults ?? [],
    displayModeResult: opts.displayModeResult ?? "grant",
    toolName: opts.toolName ?? null,
    handshake: opts.handshake ?? true,
  };
  await page.route(`${HOST_ORIGIN}/`, (r) =>
    r.fulfill({ contentType: "text/html; charset=utf-8", body: hostHtml(card ?? "", o) }),
  );
  await page.goto(`${HOST_ORIGIN}/`);
  const frame = page.frameLocator("#card");
  const calls = async (method?: string): Promise<HostCall[]> => {
    const all = await page.evaluate(() => (window as unknown as { __calls: HostCall[] }).__calls.slice());
    return method ? all.filter((c) => c.method === method) : all;
  };
  const host = (fn: string, arg?: unknown) =>
    page.evaluate(
      ([f, a]) => {
        const h = (window as unknown as { __host: Record<string, (x?: unknown) => void> }).__host;
        h[f as string]!(a);
      },
      [fn, arg] as const,
    );
  return {
    page,
    frame,
    card: frame.locator('[data-ps="v1.0.5"]'),
    calls,
    waitCalls: async (method, n) => {
      await expect
        .poll(async () => (await calls(method)).length, `作り物の Claude に ${method} が ${n} 回届く`)
        .toBe(n);
      return calls(method);
    },
    sendToolInput: (a) => host("toolInput", a),
    sendToolResult: (r) => host("toolResult", r),
    cancelTool: (reason) => host("cancel", reason),
    setContext: (p) => host("context", p),
    releaseToolCall: (name, result) => host("release", { name: name ?? null, result: result ?? null }),
    releaseMessage: (result) => host("releaseMessage", result ?? null),
    frameHeight: () => page.locator("#card").evaluate((e) => (e as HTMLIFrameElement).getBoundingClientRect().height),
  };
}

/** カードの文書の横の溢れ（px）。0 が正 */
export const cardOverflowX = (frame: FrameLocator) =>
  frame.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth);
