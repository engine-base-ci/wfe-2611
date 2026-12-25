// チケットの設定 › 節目（v1.0.4 K-1493）の試験の道具：節目のマスタの口 5 本（K-1490 の読む口 listTicketMilestones・K-1491 の書く口 4 本）を網の手前で差し替える。
//   答えの形は 11_tickets/K-1490.md の TicketMilestoneSetting（鍵 6：id・name・due_on・description・position・ticket_count）。
//   名前・期日・数は下絵 /dev/mock/v104-controls/milestones の ROWS と同じ（12 月の締め 2026-12-25 14 件・保守契約の更新 2027-01-15 6 件・新年度の準備 2027-03-31 0 件）。
//   消す口は ?move_to=<id>（別の節目に移す）か ?clear=true（節目を外す）。ほかの設定の口は settings-mock.ts の mockSettings に任せる（この道具は後から付けるので先に当たる）。
//   固定の待ちは使わない（答えは hold() で止め、返した関数を呼ぶと答える）。テストはチケットを作る人が書き、実装する人は変えない
import type { Page, Request, Route } from "@playwright/test";
import type { Reply } from "./settings-mock";

export const M_DEC = "0193c5a0-0000-7000-8000-00000000a001";
export const M_HOSHU = "0193c5a0-0000-7000-8000-00000000a002";
export const M_NENDO = "0193c5a0-0000-7000-8000-00000000a003";
export const M_NEW = "0193c5a0-0000-7000-8000-00000000a0ff";

export interface MileA {
  id: string;
  name: string;
  due_on: string;
  description: string | null;
  position: number;
  ticket_count: number | null;
  /** 色の鍵（K-1626・無い答えは灰に見える） */
  color_key?: string;
}
export const milestonesTaka = (): MileA[] => [
  {
    id: M_DEC,
    name: "12 月の締め",
    due_on: "2026-12-25",
    description: null,
    position: 10,
    ticket_count: 14,
    color_key: "indigo",
  },
  {
    id: M_HOSHU,
    name: "保守契約の更新",
    due_on: "2027-01-15",
    description: null,
    position: 20,
    ticket_count: 6,
    color_key: "indigo",
  },
  {
    id: M_NENDO,
    name: "新年度の準備",
    due_on: "2027-03-31",
    description: null,
    position: 30,
    ticket_count: 0,
    color_key: "indigo",
  },
];

export type MOp = "list" | "create" | "update" | "remove" | "reorder";
export interface MCall {
  op: MOp;
  id: string | undefined;
  body: Record<string, unknown>;
  /** 消す口の ?move_to= の値（無ければ null） */
  moveTo: string | null;
  /** 消す口の ?clear= の値（無ければ null） */
  clear: string | null;
}
export interface MMock {
  rows: MileA[];
  calls: MCall[];
  count: (op: MOp) => number;
  last: (op: MOp) => MCall | undefined;
  /** 次の 1 回だけ、この答え（"network" は網が切れる）で答える */
  script: (op: MOp, ...replies: (Reply | "network")[]) => void;
  /** この口の答えを止める（返した関数を呼ぶと答える） */
  hold: (op: MOp) => () => void;
}

const API = /\/api\/v1\/ticket_milestones(\/|\?|$)/;
const sorted = (xs: MileA[]): MileA[] => [...xs].sort((a, b) => a.position - b.position);

function opOf(method: string, seg: readonly string[]): MOp | null {
  if (method === "GET") return "list";
  if (seg[1] === "order") return "reorder";
  if (method === "POST") return "create";
  if (method === "PATCH") return "update";
  if (method === "DELETE") return "remove";
  return null;
}

/** 書く口の作り物の答え（台帳 rows も替える） */
function answer(
  mk: MMock,
  op: MOp,
  id: string | undefined,
  body: Record<string, unknown>,
  url: URL,
): { status: number; data: unknown } {
  switch (op) {
    case "list":
      return { status: 200, data: sorted(mk.rows) };
    case "create": {
      const last = Math.max(0, ...mk.rows.map((r) => r.position));
      const row: MileA = {
        id: M_NEW,
        name: String(body["name"] ?? ""),
        due_on: String(body["due_on"] ?? ""),
        description: typeof body["description"] === "string" ? body["description"] : null,
        position: last + 10,
        ticket_count: 0,
        color_key: typeof body["color_key"] === "string" ? body["color_key"] : "indigo",
      };
      mk.rows = [...mk.rows, row];
      return { status: 201, data: row };
    }
    case "update":
      mk.rows = mk.rows.map((r) => (r.id === id ? { ...r, ...(body as Partial<MileA>) } : r));
      return { status: 200, data: mk.rows.find((r) => r.id === id) };
    case "remove": {
      const gone = mk.rows.find((r) => r.id === id);
      const n = gone?.ticket_count ?? 0;
      const to = url.searchParams.get("move_to");
      mk.rows = mk.rows
        .filter((r) => r.id !== id)
        .map((r) => (r.id === to ? { ...r, ticket_count: (r.ticket_count ?? 0) + n } : r));
      return { status: 200, data: { id, moved: n } };
    }
    case "reorder": {
      const ids = (body["milestone_ids"] as string[]) ?? [];
      mk.rows = ids.map((x, i) => ({ ...mk.rows.find((r) => r.id === x)!, position: (i + 1) * 10 }));
      return { status: 200, data: sorted(mk.rows) };
    }
  }
}

/** 節目の口を差し替える。init.rows を渡すと、その並びで始める */
export async function mockMilestones(page: Page, init: { rows?: MileA[] } = {}): Promise<MMock> {
  const scripted = new Map<MOp, (Reply | "network")[]>();
  const gates = new Map<MOp, Promise<void>>();
  const mk: MMock = {
    rows: init.rows ?? milestonesTaka(),
    calls: [],
    count: (op) => mk.calls.filter((c) => c.op === op).length,
    last: (op) => [...mk.calls].reverse().find((c) => c.op === op),
    script: (op, ...r) => scripted.set(op, [...(scripted.get(op) ?? []), ...r]),
    hold: (op) => {
      let open = (): void => undefined;
      gates.set(op, new Promise<void>((r) => (open = r)));
      return () => {
        open();
        gates.delete(op);
      };
    },
  };
  await page.route(API, async (route: Route, req: Request) => {
    const url = new URL(req.url());
    const seg = url.pathname.replace("/api/v1", "").split("/").filter(Boolean);
    const op = opOf(req.method(), seg);
    if (!op) return route.fallback();
    const id = seg[1] && seg[1] !== "order" ? seg[1] : undefined;
    const body = req.postData() ? (JSON.parse(req.postData()!) as Record<string, unknown>) : {};
    mk.calls.push({ op, id, body, moveTo: url.searchParams.get("move_to"), clear: url.searchParams.get("clear") });
    const gate = gates.get(op);
    if (gate) await gate;
    const next = scripted.get(op)?.shift();
    const send = (r: Reply) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (next === "network") return route.abort("failed");
    if (next) return send(next);
    const a = answer(mk, op, id, body, url);
    return send({ status: a.status, body: { data: a.data } });
  });
  return mk;
}
