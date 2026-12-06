// チケットの設定 › 優先度（v1.0.4 K-1426）の試験の道具：優先度のマスタの口 5 本（K-1422 の読む口・K-1423 の書く口 4 本）を網の手前で差し替える。
//   答えの形は 11_tickets/K-1422.md の TicketPrioritySetting（鍵 9）。名前・色・印・数は下絵 /dev/mock/v104-controls/priorities の ROWS と同じ
//   （高・中・低・8 件・41 件・12 件）。人数の札など、ほかの設定の口は settings-mock.ts の mockSettings に任せる（この道具は後から付けるので先に当たる）。
//   固定の待ちは使わない（答えは hold() で止め、返した関数を呼ぶと答える）。テストはチケットを作る人が書き、実装する人は変えない
import type { Page, Request, Route } from "@playwright/test";
import type { Reply } from "./settings-mock";

export const P_HIGH = "0193c5a0-0000-7000-8000-00000000f001";
export const P_MID = "0193c5a0-0000-7000-8000-00000000f002";
export const P_LOW = "0193c5a0-0000-7000-8000-00000000f003";
export const P_NEW = "0193c5a0-0000-7000-8000-00000000f0ff";

export interface PrioA {
  id: string;
  key: string;
  name: string;
  color_key: string;
  dir: "up2" | "up" | "flat" | "down";
  reason_required: boolean;
  is_default: boolean;
  position: number;
  ticket_count: number | null;
}
export const prioritiesTaka = (): PrioA[] => [
  {
    id: P_HIGH,
    key: "high",
    name: "高",
    color_key: "danger",
    dir: "up",
    reason_required: true,
    is_default: false,
    position: 10,
    ticket_count: 8,
  },
  {
    id: P_MID,
    key: "mid",
    name: "中",
    color_key: "amber",
    dir: "flat",
    reason_required: false,
    is_default: true,
    position: 20,
    ticket_count: 41,
  },
  {
    id: P_LOW,
    key: "low",
    name: "低",
    color_key: "neutral",
    dir: "down",
    reason_required: false,
    is_default: false,
    position: 30,
    ticket_count: 12,
  },
];

export type POp = "list" | "create" | "update" | "remove" | "reorder";
export interface PCall {
  op: POp;
  id: string | undefined;
  body: Record<string, unknown>;
  /** 消す口の ?move_to= の値（無ければ null） */
  moveTo: string | null;
}
export interface PMock {
  rows: PrioA[];
  calls: PCall[];
  count: (op: POp) => number;
  last: (op: POp) => PCall | undefined;
  /** 次の 1 回だけ、この答え（"network" は網が切れる）で答える */
  script: (op: POp, ...replies: (Reply | "network")[]) => void;
  /** この口の答えを止める（返した関数を呼ぶと答える） */
  hold: (op: POp) => () => void;
}

const API = /\/api\/v1\/ticket_priorities(\/|\?|$)/;
const sorted = (xs: PrioA[]): PrioA[] => [...xs].sort((a, b) => a.position - b.position);

/** 優先度の口を差し替える。init.rows を渡すと、その並びで始める */
export async function mockPriorities(page: Page, init: { rows?: PrioA[] } = {}): Promise<PMock> {
  const scripted = new Map<POp, (Reply | "network")[]>();
  const gates = new Map<POp, Promise<void>>();
  const mk: PMock = {
    rows: init.rows ?? prioritiesTaka(),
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
    const m = req.method();
    const id = seg[1] && seg[1] !== "order" ? seg[1] : undefined;
    const op: POp | null =
      m === "GET"
        ? "list"
        : seg[1] === "order"
          ? "reorder"
          : m === "POST"
            ? "create"
            : m === "PATCH"
              ? "update"
              : m === "DELETE"
                ? "remove"
                : null;
    if (!op) return route.fallback();
    const body = req.postData() ? (JSON.parse(req.postData()!) as Record<string, unknown>) : {};
    mk.calls.push({ op, id, body, moveTo: url.searchParams.get("move_to") });
    const gate = gates.get(op);
    if (gate) await gate;
    const next = scripted.get(op)?.shift();
    const send = (r: Reply) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (next === "network") return route.abort("failed");
    if (next) return send(next);
    const ok = (data: unknown, status = 200) => send({ status, body: { data } });
    switch (op) {
      case "list":
        return ok(sorted(mk.rows));
      case "create": {
        const last = Math.max(0, ...mk.rows.map((r) => r.position));
        const row: PrioA = {
          id: P_NEW,
          key: "p-new",
          name: String(body["name"] ?? ""),
          color_key: String(body["color_key"] ?? "indigo"),
          dir: (body["dir"] as PrioA["dir"]) ?? "flat",
          reason_required: body["reason_required"] === true,
          is_default: false,
          position: last + 10,
          ticket_count: 0,
        };
        mk.rows = [...mk.rows, row];
        return ok(row, 201);
      }
      case "update": {
        mk.rows = mk.rows.map((r) => (r.id === id ? { ...r, ...(body as Partial<PrioA>) } : r));
        return ok(mk.rows.find((r) => r.id === id));
      }
      case "remove": {
        const gone = mk.rows.find((r) => r.id === id);
        const moved = gone?.ticket_count ?? 0;
        const to = url.searchParams.get("move_to");
        mk.rows = mk.rows
          .filter((r) => r.id !== id)
          .map((r) => (r.id === to ? { ...r, ticket_count: (r.ticket_count ?? 0) + moved } : r));
        return ok({ id, moved });
      }
      case "reorder": {
        const ids = (body["priority_ids"] as string[]) ?? [];
        mk.rows = ids.map((x, i) => ({ ...mk.rows.find((r) => r.id === x)!, position: (i + 1) * 10 }));
        return ok(sorted(mk.rows));
      }
    }
  });
  return mk;
}
