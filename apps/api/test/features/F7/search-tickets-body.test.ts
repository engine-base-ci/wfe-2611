// K-1610「探す：チケットの本文の言葉の検索（題名の一致を先に・本文は前後の抜き書き）」の単体の試験（口・本物の DB）。
//   名前の頭の行 ID（K1610-API-…）は 11_tickets/K-1610.md の行の表と 1 対 1。決めは D-193.1。
// 口：GET /api/v1/search（search・K-468）。MCP の道具 search（apps/api/src/mcp/tools/find.ts・K-1527）と ⌘K の探す欄（K-471）は同じ口を呼ぶ。
//   本文は作る口（POST /tickets）の body.doc で入れる（口が doc から text を作り、ticket_sections の鍵 body に置く・K-437）。
//   並び：番号の一致 → 題名の一致 → 本文だけの一致、その中は更新の新しい順 → id。
//   本文だけで当たった物の snippet は「番号・段の名前」の次の行（\n の後）に、一致した所の前後 30 字の抜き書き（空白と改行は 1 つの空白・切った側に「…」）。
//   題名か番号で当たった物の snippet は今までどおり「番号・段の名前」だけ。答えの鍵は 5 つのまま。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { endpointOf } from "../../harness.js";
import { jstDay } from "../../jst-clock.js";
import {
  ids,
  makeTicket,
  makeWorld,
  outsideGroup,
  qs,
  searchOk,
  setRow,
  setupSearch,
  type Hit,
  type Person,
  type SearchKit,
  type World,
} from "./search.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIND = join(HERE, "..", "..", "..", "src", "mcp", "tools", "find.ts");

let k: SearchKit;
const f = () => k.f;
const world = (prefix = "EG") => makeWorld(f(), prefix);
const ok = (who: Person, q = "") => searchOk(f(), who, q);

/** 段落ごとの本文の木 */
const para = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((x) => ({ type: "paragraph", content: [{ type: "text", text: x }] })),
});

/** 本文つきでチケットを 1 件作る（作る口・本文は段落の並び）。返すのは id と番号 */
async function makeWithBody(
  w: World,
  o: { title: string; lines: string[]; by?: Person; scope?: string },
): Promise<{ id: string; number: string }> {
  const by = o.by ?? w.me;
  const r = await f().req("POST", "/tickets", {
    body: {
      scope_id: o.scope ?? w.root,
      kind_id: w.task.id,
      title: o.title,
      assignee_member_id: by.id,
      due_on: jstDay(3),
      body: { doc: para(...o.lines) },
    },
    headers: by.auth,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  const d = ((await r.json()) as { data: { id: string; number: string } }).data;
  return { id: d.id, number: d.number };
}

/** その件の段の名前 */
async function stageOf(id: string): Promise<string> {
  return (
    await f().admin.query<{ n: string }>(
      "select s.name as n from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [id],
    )
  ).rows[0]!.n;
}
/** 段の色の鍵（K-1621：当たりの color_key はこれと同じ） */
async function stageColorOf(id: string): Promise<string> {
  return (
    await f().admin.query<{ c: string }>(
      "select s.color_key as c from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [id],
    )
  ).rows[0]!.c;
}
const hitOf = (h: Hit[], id: string): Hit => {
  const x = h.find((y) => y.id === id);
  expect(x, `${id} が答えに無い`).toBeDefined();
  return x!;
};
/** snippet の 2 行目（抜き書き）。無ければ null */
const excerptOf = (h: Hit): string | null => {
  const i = h.snippet.indexOf("\n");
  return i < 0 ? null : h.snippet.slice(i + 1);
};

beforeAll(async () => {
  k = await setupSearch();
}, 60_000);
afterAll(async () => {
  await k?.f.close();
});

describe("K-1610 探す：チケットの本文の言葉", () => {
  it("K1610-API-001 本文だけで当たる：1 件の鍵は 6 つ（色の鍵 color_key を含む・K-1621）・title は題名・snippet は「番号・段の名前」の次の行に本文の抜き書き（短い本文は全部・段落の改行は 1 つの空白）", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "月末の作業", lines: ["前の文です。", "月末に請求書を送ります。"] });
    await makeWithBody(w, { title: "別の作業", lines: ["関係のない本文"] });
    const h = await ok(w.me, qs("請求書"));
    expect(ids(h)).toEqual([t.id]);
    expect(Object.keys(h[0]!).sort()).toEqual(["color_key", "id", "kind", "snippet", "title", "url"]);
    expect(h[0]).toEqual({
      kind: "ticket",
      id: t.id,
      title: "月末の作業",
      snippet: `${t.number}・${await stageOf(t.id)}\n前の文です。 月末に請求書を送ります。`,
      url: `/tickets/${t.id}`,
      color_key: await stageColorOf(t.id),
    });
  });

  it("K1610-API-002 題名の一致が先：本文だけの一致の方が新しくても、題名で当たった物が前。題名で当たった物の snippet は「番号・段の名前」だけ（抜き書きを付けない）", async () => {
    const w = await world();
    const byTitle = await makeTicket(f(), w, { title: "請求書を送る" });
    const byBody = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    await setRow(f(), "tickets", byTitle.id, { updated_at: "2026-11-01T00:00:00Z" });
    await setRow(f(), "tickets", byBody.id, { updated_at: "2026-11-20T00:00:00Z" });
    const h = await ok(w.me, qs("請求書"));
    expect(ids(h)).toEqual([byTitle.id, byBody.id]);
    expect(hitOf(h, byTitle.id).snippet).toBe(`${byTitle.number}・${await stageOf(byTitle.id)}`);
    expect(excerptOf(hitOf(h, byBody.id))).toBe("請求書を作る");
  });

  it("K1610-API-003 番号の一致 → 題名の一致 → 本文だけの一致の順。同じ組の中は更新の新しい順", async () => {
    const w = await world();
    const target = await makeTicket(f(), w, { title: "ほかの題名" });
    const key = target.number.toLowerCase();
    const titleHit = await makeTicket(f(), w, { title: `${key} について` });
    const bodyOld = await makeWithBody(w, { title: "本文の古い方", lines: [`${key} を見ておく`] });
    const bodyNew = await makeWithBody(w, { title: "本文の新しい方", lines: [`${key} の続き`] });
    await setRow(f(), "tickets", target.id, { updated_at: "2026-11-01T00:00:00Z" });
    await setRow(f(), "tickets", titleHit.id, { updated_at: "2026-11-02T00:00:00Z" });
    await setRow(f(), "tickets", bodyOld.id, { updated_at: "2026-11-03T00:00:00Z" });
    await setRow(f(), "tickets", bodyNew.id, { updated_at: "2026-11-04T00:00:00Z" });
    expect(ids(await ok(w.me, qs(target.number)))).toEqual([target.id, titleHit.id, bodyNew.id, bodyOld.id]);
  });

  it("K1610-API-004 長い本文の抜き書き：一致した所の前 30 字・後 30 字で切り、切った側に「…」。頭に近い一致は前を切らない・終わりに近い一致は後ろを切らない", async () => {
    const w = await world();
    const mid = await makeWithBody(w, { title: "真ん中", lines: ["あ".repeat(100) + "請求書" + "い".repeat(100)] });
    const head = await makeWithBody(w, { title: "頭", lines: ["請求書" + "う".repeat(100)] });
    const tail = await makeWithBody(w, { title: "終わり", lines: ["え".repeat(100) + "請求書"] });
    const h = await ok(w.me, qs("請求書"));
    expect(excerptOf(hitOf(h, mid.id))).toBe(`…${"あ".repeat(30)}請求書${"い".repeat(30)}…`);
    expect(excerptOf(hitOf(h, head.id))).toBe(`請求書${"う".repeat(30)}…`);
    expect(excerptOf(hitOf(h, tail.id))).toBe(`…${"え".repeat(30)}請求書`);
  });

  it("K1610-API-005 本文に何度も出る：チケットは 1 件だけ（重ならない）・抜き書きは最初の一致の前後", async () => {
    const w = await world();
    const t = await makeWithBody(w, {
      title: "何度も",
      lines: ["請求書の一つ目" + "お".repeat(60), "請求書の二つ目"],
    });
    const h = await ok(w.me, qs("請求書"));
    expect(ids(h)).toEqual([t.id]);
    expect(excerptOf(h[0]!)).toBe(`請求書の一つ目${"お".repeat(26)}…`);
  });

  it("K1610-API-006 日本語の本文の表記ゆらぎ：全角の英字は半角の小文字の言葉で当たり、抜き書きは全角半角をそろえた字（NFKC）で出す。% は文字として探す", async () => {
    const w = await world();
    const wideApi = await makeWithBody(w, { title: "連携の件", lines: ["ＡＰＩの鍵を替える"] });
    const pct = await makeWithBody(w, { title: "割引の件", lines: ["割引 10% を付ける"] });
    await makeWithBody(w, { title: "割引の別件", lines: ["割引 10 を付ける"] });
    const a = await ok(w.me, qs("api"));
    expect(ids(a)).toEqual([wideApi.id]);
    expect(excerptOf(a[0]!)).toBe("APIの鍵を替える");
    expect(ids(await ok(w.me, qs("10%")))).toEqual([pct.id]);
  });

  it("K1610-API-007 見えないチケットは本文でも出ない：見えないグループ・消したチケット・他の会社・他の人の取り込みの下書き", async () => {
    const w = await world();
    const grp = await outsideGroup(f(), w);
    const acct = await f().person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const secret = await makeWithBody({ ...w, me: acct }, { title: "経理の件", lines: ["秘密の請求書"], scope: grp });
    const open = await makeWithBody(w, { title: "公開の件", lines: ["公開の請求書"] });
    const gone = await makeWithBody(w, { title: "消した件", lines: ["消した請求書"] });
    await setRow(f(), "tickets", gone.id, { deleted_at: new Date().toISOString() });
    const draft = await makeWithBody(w, { title: "下書きの件", lines: ["下書きの請求書"] });
    const imp = (
      await f().admin.query<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
        [w.tenantId, w.me.id, w.root],
      )
    ).rows[0]!.id;
    await setRow(f(), "tickets", draft.id, { draft_import_id: imp });
    const other = await world("OT");
    await makeWithBody(other, { title: "他社の件", lines: ["他社の請求書"] });
    const viewer = await f().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    expect(ids(await ok(viewer, qs("請求書")))).toEqual([open.id]);
    expect(ids(await ok(w.mate, qs("請求書")))).toEqual([open.id]);
    expect(new Set(ids(await ok(w.me, qs("請求書"))))).toEqual(new Set([open.id, draft.id]));
    expect(ids(await ok(acct, qs("請求書")))).toEqual([secret.id]);
  });

  it("K1610-API-008 件数の上限：題名で 3 件・本文だけで 4 件当たると、既定（5）は題名の 3 件の後に本文の 2 件。limit=2 は題名の 2 件だけ", async () => {
    const w = await world();
    const titles: string[] = [];
    for (let i = 0; i < 3; i += 1) titles.push((await makeTicket(f(), w, { title: `見積 ${i}` })).id);
    const bodies: string[] = [];
    for (let i = 0; i < 4; i += 1)
      bodies.push((await makeWithBody(w, { title: `作業 ${i}`, lines: [`見積を作る ${i}`] })).id);
    const all = await ok(w.me, qs("見積"));
    expect(all).toHaveLength(5);
    expect(new Set(ids(all).slice(0, 3))).toEqual(new Set(titles));
    for (const id of ids(all).slice(3)) expect(bodies).toContain(id);
    const two = await ok(w.me, qs("見積", "limit=2"));
    expect(two).toHaveLength(2);
    for (const id of ids(two)) expect(titles).toContain(id);
  });

  it("K1610-API-009 題名と本文の両方に当たる：1 件だけで題名の組に入り、snippet に抜き書きを付けない。本文が空のチケットは本文では当たらない", async () => {
    const w = await world();
    const both = await makeWithBody(w, { title: "請求書の件", lines: ["請求書を送る"] });
    await makeTicket(f(), w, { title: "空の本文" });
    const h = await ok(w.me, qs("請求書"));
    expect(ids(h)).toEqual([both.id]);
    expect(excerptOf(h[0]!)).toBeNull();
  });

  it("K1610-API-011 探す言葉の中の空白：空白 2 つ・タブ・改行・その並びは、本文と同じく 1 つの空白にそろえて比べる（段落の切れ目をまたぐ言葉も当たる）。抜き書きの位置と長さは、そろえた言葉で数える", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "月末の作業", lines: ["月末の締め", "請求書を 送ります。"] });
    await makeWithBody(w, { title: "別の作業", lines: ["請求書を送ります。"] });
    const whole = "月末の締め 請求書を 送ります。";
    const near = [
      "請求書を  送ります",
      "請求書を\t送ります",
      "請求書を\n送ります",
      "締め\n請求書",
      "締め \t\r\n 請求書",
    ];
    for (const q of near) {
      const h = await ok(w.me, qs(q));
      expect(ids(h), JSON.stringify(q)).toEqual([t.id]);
      expect(excerptOf(h[0]!), JSON.stringify(q)).toBe(whole);
    }
    const word = "見積を 直す";
    const long = await makeWithBody(w, { title: "長い本文", lines: ["あ".repeat(100) + word + "い".repeat(100)] });
    const tail = await makeWithBody(w, { title: "終わりの近く", lines: ["う".repeat(100) + word + "え".repeat(30)] });
    for (const q of ["見積を  直す", "見積を\t直す", "見積を\n直す", "見積を \t\n 直す"]) {
      const h = await ok(w.me, qs(q));
      expect(new Set(ids(h)), JSON.stringify(q)).toEqual(new Set([long.id, tail.id]));
      expect(excerptOf(hitOf(h, long.id)), JSON.stringify(q)).toBe(`…${"あ".repeat(30)}${word}${"い".repeat(30)}…`);
      expect(excerptOf(hitOf(h, tail.id)), JSON.stringify(q)).toBe(`…${"う".repeat(30)}${word}${"え".repeat(30)}`);
    }
  });

  it("K1610-API-010 MCP の道具 search も同じ口で本文に当たる：structuredContent.data の 1 件の snippet に抜き書きの行がある", async () => {
    const w = await world();
    const t = await makeWithBody(w, { title: "月末の作業", lines: ["請求書を作る"] });
    const tools = ((await import(FIND)) as { tools: { name: string; run: (...a: unknown[]) => Promise<unknown> }[] })
      .tools;
    const tool = tools.find((x) => x.name === "search")!;
    const api = async (op: string, o: { query?: Record<string, string> } = {}) => {
      const e = endpointOf(op);
      const path = e.path.replace(/^\/api\/v1/, "");
      const q = new URLSearchParams(o.query ?? {}).toString();
      const r = await f().req(e.method, q ? `${path}?${q}` : path, { headers: w.me.auth });
      const text = await r.text();
      return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
    };
    const ctx = {
      tenantId: w.tenantId,
      memberId: w.me.id,
      clientName: "Claude",
      openLink: (p: string) => `https://kaname.test${p}`,
    };
    const r = (await tool.run({ q: "請求書", kinds: ["ticket"] }, api, ctx)) as {
      isError?: boolean;
      structuredContent?: { data?: Hit[] };
    };
    expect(r.isError ?? false).toBe(false);
    const data = r.structuredContent?.data ?? [];
    expect(ids(data)).toEqual([t.id]);
    expect(excerptOf(data[0]!)).toBe("請求書を作る");
  });
});
