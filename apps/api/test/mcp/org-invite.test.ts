// K-1538「MCP の道具（M13）：会社の組み立て」の試験・その 2（招く 5 つ：invite_members・send_invitations・create_invitation_link・resend_invitation・revoke_invitation）。
//   行 ID（K1538-API-040〜059）は 11_tickets/K-1538.md の表と 1 対 1。土台は mcp.harness.ts の mcpWorld と手助け org.kit.ts（org-settings.test.ts の頭を見る）。
//   決め：Claude から招くのは許す・確かめのカードで本人が押して送る・管理者として招くのは断って Kaname で開く（D-191.13・answer=ce184b1a0f0d）。
//     invite_members（Claude が呼ぶ・読むだけ）は下書きだけを返し、招待の行もメールも作らない（口は listScopes・listGuestGroups で名前を引くだけ）。
//     send_invitations（visibility app＝確かめのカードのボタンだけが呼ぶ）が口 POST /invitations を 1 回呼ぶ。下書きの request_id を idempotency-key に渡す（二度押しは 1 回）。「そのまま送って」の直の道は無い。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { World } from "../features/F10/admin.harness.js";
import { setupOrgTools, WEB, type ToolReply } from "./org.kit.js";

const h = setupOrgTools({
  toolFiles: ["org"],
  hooks: ["f10-admin", "tickets", "guest-groups", "workspace-invitations", "workspace-invitation-link"],
});

type J = Record<string, unknown>;
const d = (r: ToolReply): J => r.data;
const OPEN = `${WEB}/members`;
const ADMIN_NO = "管理者として招くのは Kaname で";
const PLAN_OFF = "いまのプランでは使えません（設定の変更）";
const invites = (w: World) =>
  h.num("select count(*) as n from invitations where tenant_id = $1 and deleted_at is null", [w.tenantId]);
const live = (email: string) =>
  h.num("select count(*) as n from invitations where email = $1 and revoked_at is null and deleted_at is null", [
    email,
  ]);
const mailsTo = (to: string) => h.mails.filter((m) => m.to === to).length;
const addr = (k: string) => `${k}-${Math.random().toString(36).slice(2, 8)}@engine-base.example`;
const ask = (w: World, emails: string[], o: J = {}): J => ({ emails, role_key: "member", scope_id: w.eg, ...o });
/** 送る道具の引数（カードが下書きから作る形・request_id は下書きごとに 1 つ） */
const sendArgs = (w: World, emails: string[], o: J = {}): J => ({ ...ask(w, emails, o), request_id: randomUUID() });
/** 下書きの答えの draft をそのまま送る形に（カードがする事） */
const fromDraft = (t: ToolReply): J => {
  const x = d(t)["draft"] as J;
  return {
    emails: x["emails"],
    role_key: x["role_key"],
    ...(x["scope"] ? { scope_id: (x["scope"] as J)["id"] } : {}),
    ...(x["guest_group"] ? { guest_group_id: (x["guest_group"] as J)["id"] } : {}),
    ...(x["message"] ? { message: x["message"] } : {}),
    request_id: x["request_id"],
  };
};
/** 管理者が口に直に送って招待を 1 つ作る（resend・revoke の前提） */
const invited = async (w: World, email: string): Promise<string> => {
  const r = await h.api(w.admin, "POST", "/invitations", ask(w, [email]));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return String(((r.body["data"] as J)["invitations"] as J[])[0]!["id"]);
};

describe("K-1538 MCP の道具（M13）：招く", () => {
  it("K1538-API-040 invite_members（Claude から）→ 下書きだけ：{ sent false, draft { emails・role_key・scope { id, name 営業 }・guest_group null・message・request_id（uuid・下書きごとに別）} }・招待の行もメールも 0・mcp.tool_call も口の証跡も増えない", async () => {
    await h.ready();
    const w = await h.world();
    const to = [addr("a"), addr("b")];
    const [i0, m0] = [await invites(w), h.mails.length];
    const a0 = await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]);
    const t = await h.tool(w.admin, "invite_members", ask(w, to, { message: "よろしくお願いします" }));
    expect(t.isError, t.text).toBe(false);
    expect(d(t)).toEqual({
      sent: false,
      draft: {
        emails: to,
        role_key: "member",
        scope: { id: w.eg, name: "営業" },
        guest_group: null,
        message: "よろしくお願いします",
        request_id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
      },
    });
    const again = await h.tool(w.admin, "invite_members", ask(w, to));
    expect((d(again)["draft"] as J)["request_id"]).not.toBe((d(t)["draft"] as J)["request_id"]);
    expect([await invites(w), h.mails.length]).toEqual([i0, m0]);
    expect(await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId])).toBe(a0);
  });

  it("K1538-API-041 send_invitations（カードの送る）→ 口 POST /invitations の 201 の体・招待の行が宛ての数・宛てに 1 通ずつ・mail sent・本文「2 人に招待を送りました」", async () => {
    await h.ready();
    const w = await h.world();
    const to = [addr("c"), addr("d")];
    const i0 = await invites(w);
    const draft = await h.tool(w.admin, "invite_members", ask(w, to));
    const t = await h.tool(w.admin, "send_invitations", fromDraft(draft));
    expect(t.isError, t.text).toBe(false);
    const list = (d(t)["data"] as J)["invitations"] as J[];
    expect(list.map((x) => x["email"]).sort()).toEqual([...to].sort());
    expect(list.every((x) => x["mail"] === "sent")).toBe(true);
    expect(t.text).toContain("2 人に招待を送りました");
    expect(await invites(w)).toBe(i0 + 2);
    for (const a of to) expect(mailsTo(a), a).toBe(1);
  });

  it("K1538-API-042 揺れ：同じ下書き（同じ request_id）を 2 回送る（カードの二度押し・同時も）→ 2 回とも同じ招待の id・メールは 1 通・招待は 1 つ／別の下書きで同じ宛ては口と同じ（前のを取り消して新しく・生きているのは 1 つ）", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("e");
    const args = fromDraft(await h.tool(w.admin, "invite_members", ask(w, [to])));
    const [a, b] = await Promise.all([
      h.tool(w.admin, "send_invitations", args),
      h.tool(w.admin, "send_invitations", args),
    ]);
    const c = await h.tool(w.admin, "send_invitations", args);
    const ids = [a, b, c].map(
      (t) => ((d(t)["data"] as J | undefined)?.["invitations"] as J[] | undefined)?.[0]?.["id"],
    );
    expect(typeof ids[0], JSON.stringify([a, b, c].map((t) => t.text))).toBe("string");
    expect(new Set(ids).size, JSON.stringify([a, b, c].map((t) => t.text))).toBe(1);
    expect(mailsTo(to)).toBe(1);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(1);
    const other = fromDraft(await h.tool(w.admin, "invite_members", ask(w, [to])));
    expect((await h.tool(w.admin, "send_invitations", other)).isError).toBe(false);
    expect(await live(to)).toBe(1);
  });

  it("K1538-API-043 入口：send_invitations は確かめのカードのボタンだけ（_meta.ui.visibility が app だけ）・invite_members は Claude とカードの両方", async () => {
    await h.ready();
    const w = await h.world();
    const byName = Object.fromEntries((await h.tools(w.admin)).map((t) => [String(t["name"]), t]));
    const ui = (n: string) => (byName[n]?.["_meta"] as J)["ui"] as J;
    expect(ui("send_invitations")["visibility"]).toEqual(["app"]);
    expect(ui("invite_members")["visibility"]).toEqual(["model", "app"]);
    expect((byName["send_invitations"]?.["annotations"] as J)["destructiveHint"]).toBe(true);
  });

  it("K1601-API-004 全部許可のつなぎ（confirm_mode all）：tools/list の send_invitations の visibility が model と app（annotations は同じ）・下書きの後に Claude から送ると招待が届く／毎回確かめるに戻すと app だけ", async () => {
    await h.ready();
    const w = await h.world();
    const uiOf = async () => {
      const byName = Object.fromEntries((await h.tools(w.admin)).map((t) => [String(t["name"]), t]));
      return {
        send: ((byName["send_invitations"]?.["_meta"] as J)["ui"] as J)["visibility"],
        draft: ((byName["invite_members"]?.["_meta"] as J)["ui"] as J)["visibility"],
        destructive: (byName["send_invitations"]?.["annotations"] as J)["destructiveHint"],
      };
    };
    await h.confirmMode(w.admin, "all");
    try {
      expect(await uiOf()).toEqual({ send: ["model", "app"], draft: ["model", "app"], destructive: true });
      const to = addr("k1601");
      const i0 = await invites(w);
      const draft = await h.tool(w.admin, "invite_members", ask(w, [to]));
      // 招くの下書きは全部許可でも下書きのまま（送るのは send_invitations の 1 か所）
      expect(d(draft)["sent"]).toBe(false);
      expect([await invites(w), mailsTo(to)]).toEqual([i0, 0]);
      const t = await h.tool(w.admin, "send_invitations", fromDraft(draft));
      expect(t.isError, t.text).toBe(false);
      expect(t.text).toContain("1 人に招待を送りました");
      expect([await invites(w), mailsTo(to)]).toEqual([i0 + 1, 1]);
      expect(await h.mcpAudits(w.tenantId, "send_invitations")).toHaveLength(1);
    } finally {
      await h.confirmMode(w.admin, "ask");
    }
    expect(await uiOf()).toEqual({ send: ["app"], draft: ["model", "app"], destructive: true });
  });

  it("K1601-API-010 全部許可のつなぎの tools/list：send_invitations・invite_members の説明に確かめのカード前提の字が出ず全部許可の字が出る（入力の形・印は同じ）／毎回確かめるは前の字のまま", async () => {
    await h.ready();
    const w = await h.world();
    const SEND_ASK =
      "確かめのカードの「送る」だけが呼びます。下書きの宛てに招待を送ります。メールが相手に届きます（戻せません）。" +
      "同じ下書き（request_id）は 1 回だけ送ります。管理者と招く権限の人だけが呼べます。";
    const DRAFT_ASK =
      "人をメールで招く下書きを作ります。この道具は送りません。下書きを確かめのカードに出し、本人が押して送ります。" +
      "管理者として招くのは Kaname で行います（断って招待の画面を開きます）。管理者と招く権限の人だけが呼べます。";
    const list = async () => Object.fromEntries((await h.tools(w.admin)).map((t) => [String(t["name"]), t]));
    const before = await list();
    expect(before["send_invitations"]?.["description"]).toBe(SEND_ASK);
    expect(before["invite_members"]?.["description"]).toBe(DRAFT_ASK);
    await h.confirmMode(w.admin, "all");
    try {
      const all = await list();
      expect(Object.keys(all)).toEqual(Object.keys(before));
      for (const [name, t] of Object.entries(all)) {
        const was = before[name]!;
        expect(String(t["description"]), name).not.toMatch(/確かめのカード|下書きのカード|既定は下書き/);
        expect(t["inputSchema"], name).toEqual(was["inputSchema"]);
        expect(t["annotations"], name).toEqual(was["annotations"]);
        // 確かめのカードの道具でない物は同じ字
        if (!["send_invitations", "invite_members"].includes(name))
          expect(t["description"], name).toBe(was["description"]);
      }
      const send = String(all["send_invitations"]?.["description"]);
      expect(send).not.toContain("だけが呼びます");
      expect(send).toContain("このつなぎは全部許可です");
      expect(send).toContain("Claude が呼べます");
      expect(send).toContain("下書きの宛てに招待を送ります。メールが相手に届きます（戻せません）。");
      const draft = String(all["invite_members"]?.["description"]);
      expect(draft).not.toContain("本人が押して送ります");
      expect(draft).toContain("このつなぎは全部許可です");
      expect(draft).toContain("人をメールで招く下書きを作ります。この道具は送りません。");
    } finally {
      await h.confirmMode(w.admin, "ask");
    }
    expect(await list()).toEqual(before);
  });

  it("K1601-API-013 全部許可のつなぎの invite_members の答えの字：確かめのカードで「送る」を押す案内が出ず、draft を send_invitations に渡すと言う（下書きの中身・行とメール 0 は同じ）／毎回確かめるは前の字のまま", async () => {
    await h.ready();
    const w = await h.world();
    const ASK_TEXT =
      "下書きを作りました。確かめのカードで宛て・役割・グループを確かめて「送る」を押してください（まだ送っていません）";
    const to = [addr("y")];
    const [i0, m0] = [await invites(w), h.mails.length];
    const before = await h.tool(w.admin, "invite_members", ask(w, to, { message: "よろしくお願いします" }));
    expect(before.text).toBe(ASK_TEXT);
    await h.confirmMode(w.admin, "all");
    try {
      const t = await h.tool(w.admin, "invite_members", ask(w, to, { message: "よろしくお願いします" }));
      expect(t.isError, t.text).toBe(false);
      expect(t.text).not.toMatch(/カード|押して|「送る」/);
      expect(t.text.startsWith("下書きを作りました。")).toBe(true);
      expect(t.text).toContain("このつなぎは全部許可です");
      expect(t.text).toContain("まだ実行していません");
      expect(t.text).toContain("send_invitations");
      // 下書きの中身は毎回確かめると同じ形（request_id だけ下書きごとに別）
      const noId = (x: ToolReply): J =>
        Object.fromEntries(Object.entries(d(x)["draft"] as J).filter(([k]) => k !== "request_id"));
      expect(noId(t)).toEqual(noId(before));
      expect((d(t)["draft"] as J)["request_id"]).not.toBe((d(before)["draft"] as J)["request_id"]);
      expect(d(t)["sent"]).toBe(false);
      expect([await invites(w), h.mails.length]).toEqual([i0, m0]);
      // 答えの字のとおりに draft を渡すと送れる（別の読み直し：招待の行とメール）
      const sent = await h.tool(w.admin, "send_invitations", fromDraft(t));
      expect(sent.isError, sent.text).toBe(false);
      expect([await invites(w), mailsTo(to[0]!)]).toEqual([i0 + 1, 1]);
      // 管理者として招く断りの字（カードへの案内ではない）は同じ
      const admin = await h.tool(w.admin, "invite_members", ask(w, [addr("z")], { role_key: "admin" }));
      expect(admin.isError).toBe(true);
      expect(admin.text).toContain(ADMIN_NO);
    } finally {
      await h.confirmMode(w.admin, "ask");
    }
    expect((await h.tool(w.admin, "invite_members", ask(w, to))).text).toBe(ASK_TEXT);
  });

  it("K1538-API-044 管理者として招く（role_key admin）→ invite_members・send_invitations とも口を呼ばず断る・本文に「管理者として招くのは Kaname で」と /members の住所・structuredContent { open_url }・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("g");
    // invite_members の入力に request_id は無い（additionalProperties false・入力の確かめは run より先）。request_id は send_invitations だけ
    const args: J = {
      invite_members: ask(w, [to], { role_key: "admin" }),
      send_invitations: sendArgs(w, [to], { role_key: "admin" }),
    };
    for (const n of ["invite_members", "send_invitations"]) {
      const t = await h.tool(w.admin, n, args[n] as J);
      expect(t.isError, n).toBe(true);
      expect(t.text, n).toContain(ADMIN_NO);
      expect(t.text, n).toContain(OPEN);
      expect(d(t), n).toEqual({ open_url: OPEN });
      expect(await h.mcpAudits(w.tenantId, n), n).toEqual([]);
    }
    expect(mailsTo(to)).toBe(0);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(0);
  });

  it("K1538-API-045 ゲストとして招く（requester・guest_group_id）→ 下書きに { guest_group { id, name セイコー商事 }・scope null } → 送ると guest_group_id と requester の招待", async () => {
    await h.ready();
    const w = await h.world();
    const gid = (
      await h.one<{ id: string }>(
        "insert into guest_groups (tenant_id, name, request_scope_id, created_by) values ($1, 'セイコー商事', $2, $3) returning id",
        [w.tenantId, w.eg, w.admin.id],
      )
    ).id;
    const to = addr("h");
    const draft = await h.tool(w.admin, "invite_members", { emails: [to], role_key: "requester", guest_group_id: gid });
    expect(d(draft)["draft"]).toMatchObject({
      role_key: "requester",
      scope: null,
      guest_group: { id: gid, name: "セイコー商事" },
    });
    const t = await h.tool(w.admin, "send_invitations", fromDraft(draft));
    expect(t.isError, t.text).toBe(false);
    expect(await h.one<J>("select guest_group_id, role_id from invitations where email = $1", [to])).toEqual({
      guest_group_id: gid,
      role_id: "requester",
    });
  });

  it("K1538-API-046 入力：メールの形でない・51 人・グループとゲストの両方を送る → 口に直に送ったのと同じ status と code・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const i0 = await invites(w);
    const many = Array.from({ length: 51 }, (_, i) => `many${i}-${Date.now()}@engine-base.example`);
    for (const body of [
      ask(w, ["not-mail"]),
      ask(w, many),
      ask(w, [addr("i")], { guest_group_id: "00000000-0000-4000-8000-0000000000dd" }),
    ]) {
      const t = await h.tool(w.admin, "send_invitations", { ...body, request_id: randomUUID() });
      const api = await h.api(w.admin, "POST", "/invitations", body);
      expect(api.status).toBe(422);
      expect(t.isError).toBe(true);
      expect(d(t)).toEqual({ status: api.status, code: api.body["code"] ?? null });
    }
    expect(await invites(w)).toBe(i0);
  });

  it("K1538-API-047 対象の状態：送った時に口が断る（もう入っている人 409 E-INV-010・下書きの後にグループを消した 404 E-INV-011）→ isError・{ status, code }・本文・メール 0", async () => {
    await h.ready();
    const w = await h.world();
    const r1 = await h.tool(w.admin, "send_invitations", sendArgs(w, [w.member.email]));
    expect(d(r1)).toEqual({ status: 409, code: "E-INV-010" });
    expect(r1.text).toContain("もうこのワークスペースに入っています");
    expect(mailsTo(w.member.email)).toBe(0);
    const to = addr("j");
    const draft = await h.tool(w.admin, "invite_members", ask(w, [to], { scope_id: w.ac }));
    await h.rows("update scopes set deleted_at = now() where id = $1", [w.ac]);
    const r2 = await h.tool(w.admin, "send_invitations", fromDraft(draft));
    expect(d(r2)).toEqual({ status: 404, code: "E-INV-011" });
    expect(r2.text).toBe("見つかりません（消されたか、見る権限がありません）");
    expect(mailsTo(to)).toBe(0);
  });

  it("K1538-API-048 役割：招く権限の無い人（マネージャー・メンバー・閲覧のみ）→ send_invitations は 403 FORBIDDEN「この操作をする権限がありません」・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("k");
    for (const p of [w.mgr, w.member, w.viewer]) {
      const t = await h.tool(p, "send_invitations", sendArgs(w, [to]));
      expect(d(t), p.name).toEqual({ status: 403, code: "FORBIDDEN" });
      expect(t.text, p.name).toBe("この操作をする権限がありません");
    }
    expect(mailsTo(to)).toBe(0);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(0);
  });

  it("K1538-API-049 時間：下書きの後に設定の変更を閉じる → 送ると「いまのプランでは使えません（設定の変更）」・メール 0／開け直すと同じ下書きで送れる", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("l");
    const args = fromDraft(await h.tool(w.admin, "invite_members", ask(w, [to])));
    h.closeGroup(w.tenantId, "settings_write");
    const t = await h.tool(w.admin, "send_invitations", args);
    expect(t.isError).toBe(true);
    expect(t.text).toContain(PLAN_OFF);
    expect(mailsTo(to)).toBe(0);
    h.openGroup(w.tenantId, "settings_write");
    expect((await h.tool(w.admin, "send_invitations", args)).isError).toBe(false);
    expect(mailsTo(to)).toBe(1);
  });

  it("K1538-API-050 時間：下書きの後に押す人の役割が管理者からメンバーに変わる → 送ると 403・メール 0", async () => {
    await h.ready();
    const w = await h.world();
    const boss = await h.make(w, "boss", "管理者だった人", { role: "admin" });
    const to = addr("m");
    const draft = await h.tool(boss, "invite_members", ask(w, [to]));
    expect(draft.isError, draft.text).toBe(false);
    await h.rows("update tenant_memberships set role = 'member' where member_id = $1", [boss.id]);
    const t = await h.tool(boss, "send_invitations", fromDraft(draft));
    expect(d(t)).toEqual({ status: 403, code: "FORBIDDEN" });
    expect(mailsTo(to)).toBe(0);
  });

  it("K1538-API-051 失敗：メールが送れない宛て → 201 でその宛ての mail が failed・本文に「送れなかった宛て：1 人」・証跡 invitation.mail_failed 1 行", async () => {
    await h.ready();
    const w = await h.world();
    const ok = addr("n");
    const ng = addr("o");
    h.failMailTo.add(ng);
    try {
      const t = await h.tool(w.admin, "send_invitations", sendArgs(w, [ok, ng]));
      expect(t.isError, t.text).toBe(false);
      const list = (d(t)["data"] as J)["invitations"] as J[];
      expect(list.find((x) => x["email"] === ng)?.["mail"]).toBe("failed");
      expect(list.find((x) => x["email"] === ok)?.["mail"]).toBe("sent");
      expect(t.text).toContain("送れなかった宛て：1 人");
      expect(await h.audits(w.tenantId, "invitation.mail_failed")).toBe(1);
    } finally {
      h.failMailTo.delete(ng);
    }
  });

  it("K1538-API-052 create_invitation_link（メンバーの役割）→ 201 の体 { data { url, expires_at } }・2 回呼ぶと別の url で招待の行が 2 つ", async () => {
    await h.ready();
    const w = await h.world();
    const i0 = await invites(w);
    const a = await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "member" });
    expect(a.isError, a.text).toBe(false);
    const data = d(a)["data"] as J;
    expect(String(data["url"])).toMatch(/^https:\/\/app\.kaname\.test\//);
    expect(typeof data["expires_at"]).toBe("string");
    const b = await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "member" });
    expect((d(b)["data"] as J)["url"]).not.toBe(data["url"]);
    expect(await invites(w)).toBe(i0 + 2);
  });

  it("K1538-API-053 create_invitation_link（role_key admin）→ 口を呼ばず断る（本文・open_url）・行 0／マネージャー → 403", async () => {
    await h.ready();
    const w = await h.world();
    const i0 = await invites(w);
    const t = await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "admin" });
    expect(t.isError).toBe(true);
    expect(t.text).toContain(ADMIN_NO);
    expect(d(t)).toEqual({ open_url: OPEN });
    const m = await h.tool(w.mgr, "create_invitation_link", { scope_id: w.eg, role_key: "member" });
    expect(d(m)).toEqual({ status: 403, code: "FORBIDDEN" });
    expect(await invites(w)).toBe(i0);
  });

  it("K1538-API-054 resend_invitation → 200・その宛てにもう 1 通／同じ日の 2 回目 → 409 E-INV-019・本文「今日もう送り直しました」・メールは増えない", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("p");
    const id = await invited(w, to);
    const t = await h.tool(w.admin, "resend_invitation", { id });
    expect(t.isError, t.text).toBe(false);
    expect(mailsTo(to)).toBe(2);
    const again = await h.tool(w.admin, "resend_invitation", { id });
    expect(d(again)).toEqual({ status: 409, code: "E-INV-019" });
    expect(again.text).toContain("今日もう送り直しました");
    expect(mailsTo(to)).toBe(2);
  });

  it("K1538-API-055 resend_invitation の相手の状態：取り消した 409 E-INV-018・使われた 409 E-INV-017・無い 404 E-INV-016 → メールは出ない", async () => {
    await h.ready();
    const w = await h.world();
    const r = addr("q");
    const revoked = await invited(w, r);
    await h.rows("update invitations set revoked_at = now() where id = $1", [revoked]);
    expect(d(await h.tool(w.admin, "resend_invitation", { id: revoked }))).toEqual({ status: 409, code: "E-INV-018" });
    const u = addr("r");
    const used = await invited(w, u);
    await h.rows("update invitations set accepted_member_id = $2 where id = $1", [used, w.member.id]);
    expect(d(await h.tool(w.admin, "resend_invitation", { id: used }))).toEqual({ status: 409, code: "E-INV-017" });
    const none = await h.tool(w.admin, "resend_invitation", { id: "00000000-0000-4000-8000-0000000000dd" });
    expect(d(none)).toEqual({ status: 404, code: "E-INV-016" });
    expect([mailsTo(r), mailsTo(u)]).toEqual([1, 1]);
  });

  it("K1538-API-056 revoke_invitation → revoked_at が付き、口 GET /workspace/members の招待中から消える・メールは出ない／2 回目 → 409 E-INV-018", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("s");
    const id = await invited(w, to);
    const t = await h.tool(w.admin, "revoke_invitation", { id });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select revoked_at from invitations where id = $1", [id]))["revoked_at"]).not.toBeNull();
    expect(JSON.stringify((await h.api(w.admin, "GET", "/workspace/members")).body)).not.toContain(to);
    expect(mailsTo(to)).toBe(1);
    expect(d(await h.tool(w.admin, "revoke_invitation", { id }))).toEqual({ status: 409, code: "E-INV-018" });
  });

  it("K1538-API-057 守り：送り直し・取り消しをマネージャー・メンバーが → 403／別の会社の管理者が → 404・この会社の招待は変わらずメールも出ない", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("t");
    const id = await invited(w, to);
    for (const p of [w.mgr, w.member]) {
      expect(d(await h.tool(p, "resend_invitation", { id }))["status"], p.name).toBe(403);
      expect(d(await h.tool(p, "revoke_invitation", { id }))["status"], p.name).toBe(403);
    }
    for (const n of ["resend_invitation", "revoke_invitation"])
      expect(d(await h.tool(w.outsider, n, { id }))["status"], n).toBe(404);
    expect(await h.one("select revoked_at, resent_at from invitations where id = $1", [id])).toEqual({
      revoked_at: null,
      resent_at: null,
    });
    expect(mailsTo(to)).toBe(1);
  });

  it("K1538-API-058 記録：下書きでは mcp.tool_call なし・送る・送り直し・取り消し・リンクは mcp.tool_call 1 行ずつ（押した人・via claude・口と状態）と口の証跡", async () => {
    await h.ready();
    const w = await h.world();
    await h.tool(w.admin, "invite_members", ask(w, [addr("u")]));
    expect(await h.mcpAudits(w.tenantId, "invite_members")).toEqual([]);
    await h.tool(w.admin, "send_invitations", sendArgs(w, [addr("v")]));
    const id = await invited(w, addr("w"));
    await h.tool(w.admin, "resend_invitation", { id });
    await h.tool(w.admin, "revoke_invitation", { id });
    await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "member" });
    const want: [string, string, number][] = [
      ["send_invitations", "createInvitations", 201],
      ["resend_invitation", "resendInvitation", 200],
      ["revoke_invitation", "revokeInvitation", 200],
      ["create_invitation_link", "createInvitationLink", 201],
    ];
    for (const [tool, op, status] of want) {
      const rows = await h.mcpAudits(w.tenantId, tool);
      expect(rows.length, tool).toBe(1);
      expect(rows[0]!["actor_member_id"], tool).toBe(w.admin.id);
      expect(rows[0]!["payload"], tool).toMatchObject({ via: "claude", operations: [{ operation_id: op, status }] });
    }
    for (const a of ["invitation.resend", "invitation.revoke", "invitation.link_created"])
      expect(await h.audits(w.tenantId, a), a).toBe(1);
  });

  it("K1538-API-059 失敗：送った時に DB が落ちる（invitations の insert）→ isError・{ status 503, code E-PAGE-003 }・行もメールも 0・同じ下書きで送り直すと 1 通", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("x");
    const args = fromDraft(await h.tool(w.admin, "invite_members", ask(w, [to])));
    await h.breakOn("invitations", w.tenantId, "insert", async () => {
      const t = await h.tool(w.admin, "send_invitations", args);
      expect(d(t)).toEqual({ status: 503, code: "E-PAGE-003" });
    });
    expect([mailsTo(to), await h.num("select count(*) as n from invitations where email = $1", [to])]).toEqual([0, 0]);
    const retry = await h.tool(w.admin, "send_invitations", args);
    expect(retry.isError, retry.text).toBe(false);
    expect(mailsTo(to)).toBe(1);
  });
});
