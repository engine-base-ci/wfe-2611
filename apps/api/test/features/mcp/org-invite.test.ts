// K-1538「MCP の道具（M13）：会社の組み立て」の試験・その 2（招く 4 つ：invite_members・create_invitation_link・resend_invitation・revoke_invitation）。
//   行 ID（K1538-API-040〜059）は 11_tickets/K-1538.md の表と 1 対 1。土台と名前は org-settings.test.ts の頭に書いた K-1516 の mcp.harness.ts。
//   決め：Claude から招くのは許す・確かめのカードで本人が押して送る・管理者として招くのは断って Kaname で開く（D-191.13・answer=ce184b1a0f0d）。
//     invite_members を Claude（モデル）が呼ぶと下書き（カード）だけを返し、招待の行もメールも作らない。カードのボタン（h.press）で初めて口 POST /invitations を呼ぶ。
//     「そのまま作って」の直の道は招くには無い（メールが外に出るので必ず押す）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import type { World } from "../F10/admin.harness.js";
import { setupMcp, type ToolReply } from "./mcp.harness.js";

const h = setupMcp({
  hooks: ["f10-admin", "tickets", "guest-groups", "workspace-invitations", "workspace-invitation-link"],
});

type J = Record<string, unknown>;
const d = (r: ToolReply): J => r.data as J;
const OPEN = "https://app.kaname.test/members";
const PLAN_OFF = "いまのプランでは使えません";
const invites = (w: World) =>
  h.num("select count(*) as n from invitations where tenant_id = $1 and deleted_at is null", [w.tenantId]);
const mailsTo = (to: string) => h.mails.filter((m) => m.to === to).length;
const addr = (k: string) => `${k}-${Math.random().toString(36).slice(2, 8)}@engine-base.example`;
const ask = (w: World, emails: string[], o: J = {}) => ({ emails, role_key: "member", scope_id: w.eg, ...o });
/** 管理者が口に直に送って招待を 1 つ作る（resend・revoke の前提） */
const invited = async (w: World, email: string): Promise<string> => {
  const r = await h.call(w.admin, "POST", "/invitations", { body: ask(w, [email]) });
  expect(r.status, await r.clone().text()).toBe(201);
  return String(((await h.json(r))["invitations"] as J[])[0]!["id"]);
};

describe("K-1538 MCP の道具（M13）：招く", () => {
  it("K1538-API-040 invite_members（Claude から）→ 下書きだけ：isError でない・draft に宛て・役割・グループの名前・一言・カードの合言葉・招待の行もメールも 0・証跡も増えない", async () => {
    await h.ready();
    const w = await h.world();
    const to = [addr("a"), addr("b")];
    const [i0, m0] = [await invites(w), h.mails.length];
    const a0 = await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]);
    const t = await h.tool(w.admin, "invite_members", ask(w, to, { message: "よろしくお願いします" }));
    expect(t.isError, t.text).toBe(false);
    expect(d(t)["draft"]).toMatchObject({
      emails: to,
      role_key: "member",
      scope: { id: w.eg, name: "営業" },
      message: "よろしくお願いします",
    });
    expect(d(t)["sent"]).toBe(false);
    expect(Object.keys(t.meta)).toContain("confirm_token");
    expect([await invites(w), h.mails.length]).toEqual([i0, m0]);
    expect(await h.num("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId])).toBe(a0);
  });

  it("K1538-API-041 カードで押す → 口 POST /invitations の 201 の体・招待の行が宛ての数・宛てに 1 通ずつ・答えの mail は sent", async () => {
    await h.ready();
    const w = await h.world();
    const to = [addr("c"), addr("d")];
    const i0 = await invites(w);
    const draft = await h.tool(w.admin, "invite_members", ask(w, to));
    const t = await h.press(w.admin, draft);
    expect(t.isError, t.text).toBe(false);
    const list = d(t)["invitations"] as J[];
    expect(list.map((x) => x["email"]).sort()).toEqual([...to].sort());
    expect(list.every((x) => x["mail"] === "sent")).toBe(true);
    expect(await invites(w)).toBe(i0 + 2);
    for (const a of to) expect(mailsTo(a), a).toBe(1);
  });

  it("K1538-API-042 揺れ：同じ下書きをもう一度押す（同じ合言葉・同時の 2 回も）→ 送るのは 1 回・2 回目は isError・行もメールも増えない", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("e");
    const draft = await h.tool(w.admin, "invite_members", ask(w, [to]));
    const [a, b] = await Promise.all([h.press(w.admin, draft), h.press(w.admin, draft)]);
    expect([a.isError, b.isError].sort()).toEqual([false, true]);
    expect(mailsTo(to)).toBe(1);
    const again = await h.press(w.admin, draft);
    expect(again.isError).toBe(true);
    expect(mailsTo(to)).toBe(1);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(1);
  });

  it("K1538-API-043 入口：合言葉を書き換えた・ほかの管理者が押す・Claude が合言葉を作って呼ぶ → どれも送らない（isError・行とメール 0）", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("f");
    const draft = await h.tool(w.admin, "invite_members", ask(w, [to]));
    const forged = await h.press(w.admin, draft, { token: `${String(draft.meta["confirm_token"])}x` });
    expect(forged.isError).toBe(true);
    const other = await h.press(w.admin2, draft);
    expect(other.isError).toBe(true);
    const model = await h.tool(w.admin, "invite_members", {
      ...ask(w, [to]),
      confirm_token: draft.meta["confirm_token"],
    });
    expect(model.isError || d(model)["sent"] === false).toBe(true);
    expect(mailsTo(to)).toBe(0);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(0);
  });

  it("K1538-API-044 管理者として招く（role_key admin）→ 下書きを出さず断る・字に「管理者として招くのは Kaname で」・Kaname で開くの先・本人確認を取り直した後でも同じ・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("g");
    for (const o of [{}, { su: h.suNow() }]) {
      const t = await h.tool(w.admin, "invite_members", ask(w, [to], { role_key: "admin" }), o);
      expect(t.isError).toBe(true);
      expect(t.text).toContain("管理者として招くのは Kaname で");
      expect(d(t)["open_url"]).toBe(OPEN);
      expect(Object.keys(t.meta)).not.toContain("confirm_token");
    }
    expect(mailsTo(to)).toBe(0);
    expect(await h.num("select count(*) as n from invitations where email = $1", [to])).toBe(0);
  });

  it("K1538-API-045 ゲストとして招く（role_key requester・guest_group_id）→ 下書きにゲストのグループの名前 → 押すと 201・招待の行の guest_group_id が付く", async () => {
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
    expect(d(draft)["draft"]).toMatchObject({ role_key: "requester", guest_group: { id: gid, name: "セイコー商事" } });
    const t = await h.press(w.admin, draft);
    expect(t.isError, t.text).toBe(false);
    expect(await h.one<J>("select guest_group_id, role_id from invitations where email = $1", [to])).toEqual({
      guest_group_id: gid,
      role_id: "requester",
    });
  });

  it("K1538-API-046 入力：メールの形でない・51 人・グループとゲストの両方 → 下書きの段で isError・422（details は口に直に送った答えと同じ）・合言葉なし・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const i0 = await invites(w);
    const many = Array.from({ length: 51 }, (_, i) => `many${i}-${Date.now()}@engine-base.example`);
    for (const body of [
      ask(w, ["not-mail"]),
      ask(w, many),
      ask(w, [addr("i")], { guest_group_id: "00000000-0000-4000-8000-0000000000dd" }),
    ]) {
      const t = await h.tool(w.admin, "invite_members", body);
      const r = await h.call(w.admin, "POST", "/invitations", { body });
      expect(t.isError).toBe(true);
      expect(d(t)["status"]).toBe(r.status);
      expect(d(t)["status"]).toBe(422);
      expect(Object.keys(t.meta)).not.toContain("confirm_token");
    }
    expect(await invites(w)).toBe(i0 + 0);
    expect(h.mails.filter((m) => m.to === "not-mail").length).toBe(0);
  });

  it("K1538-API-047 対象の状態：押した時に口が断る（もう入っている人 E-INV-010・グループを消した E-INV-011）→ isError・口の code と文・メール 0", async () => {
    await h.ready();
    const w = await h.world();
    const already = await h.tool(w.admin, "invite_members", ask(w, [w.member.email]));
    const r1 = await h.press(w.admin, already);
    expect(d(r1)).toMatchObject({ status: 409, code: "E-INV-010" });
    expect(r1.text).toContain("もうこのワークスペースに入っています");
    expect(mailsTo(w.member.email)).toBe(0);
    const to = addr("j");
    const gone = await h.tool(w.admin, "invite_members", ask(w, [to], { scope_id: w.ac }));
    await h.rows("update scopes set deleted_at = now() where id = $1", [w.ac]);
    const r2 = await h.press(w.admin, gone);
    expect(d(r2)).toMatchObject({ status: 404, code: "E-INV-011" });
    expect(mailsTo(to)).toBe(0);
  });

  it("K1538-API-048 役割：招く権限の無い人（マネージャー・メンバー・閲覧のみ）→ 下書きの段で 403・合言葉なし・行とメール 0", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("k");
    for (const p of [w.mgr, w.member, w.viewer]) {
      const t = await h.tool(p, "invite_members", ask(w, [to]));
      expect(d(t), p.name).toMatchObject({ status: 403 });
      expect(Object.keys(t.meta), p.name).not.toContain("confirm_token");
    }
    expect(mailsTo(to)).toBe(0);
  });

  it("K1538-API-049 時間：下書きの後に設定の変更を閉じる → 押すと「いまのプランでは使えません」・メール 0・開け直して新しく下書きすれば送れる", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("l");
    const draft = await h.tool(w.admin, "invite_members", ask(w, [to]));
    await h.closeGroup(w.tenantId, "設定の変更");
    const t = await h.press(w.admin, draft);
    expect(t.isError).toBe(true);
    expect(t.text).toContain(PLAN_OFF);
    expect(mailsTo(to)).toBe(0);
    await h.openGroup(w.tenantId, "設定の変更");
    const fresh = await h.tool(w.admin, "invite_members", ask(w, [to]));
    expect((await h.press(w.admin, fresh)).isError).toBe(false);
    expect(mailsTo(to)).toBe(1);
  });

  it("K1538-API-050 時間：下書きの後に押す人の役割が管理者からメンバーに変わる → 押すと 403・メール 0", async () => {
    await h.ready();
    const w = await h.world();
    const boss = await h.make(w, "boss", "管理者だった人", { role: "admin" });
    const to = addr("m");
    const draft = await h.tool(boss, "invite_members", ask(w, [to]));
    expect(draft.isError, draft.text).toBe(false);
    await h.rows("update tenant_memberships set role = 'member' where member_id = $1", [boss.id]);
    const t = await h.press(boss, draft);
    expect(d(t)).toMatchObject({ status: 403 });
    expect(mailsTo(to)).toBe(0);
  });

  it("K1538-API-051 失敗：メールが送れない宛て → 押した答えは 201 でその宛ての mail が failed・字に送れなかった宛ての数・証跡 invitation.mail_failed", async () => {
    await h.ready();
    const w = await h.world();
    const ok = addr("n");
    const ng = addr("o");
    h.failMailTo.add(ng);
    try {
      const t = await h.press(w.admin, await h.tool(w.admin, "invite_members", ask(w, [ok, ng])));
      expect(t.isError, t.text).toBe(false);
      const list = d(t)["invitations"] as J[];
      expect(list.find((x) => x["email"] === ng)?.["mail"]).toBe("failed");
      expect(list.find((x) => x["email"] === ok)?.["mail"]).toBe("sent");
      expect(t.text).toMatch(/送れなかった[^0-9]*1/);
      expect(await h.audits(w.tenantId, "invitation.mail_failed")).toBe(1);
    } finally {
      h.failMailTo.delete(ng);
    }
  });

  it("K1538-API-052 create_invitation_link（メンバーの役割）→ 201 の体（url・expires_at）・招待の行が 1 つ・2 回呼ぶと 2 本（冪等にしない口のまま）", async () => {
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

  it("K1538-API-053 create_invitation_link（role_key admin）→ 口を呼ばず断る・「管理者として招くのは Kaname で」・Kaname で開くの先・行 0／マネージャー → 403", async () => {
    await h.ready();
    const w = await h.world();
    const i0 = await invites(w);
    const t = await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "admin" }, { su: h.suNow() });
    expect(t.isError).toBe(true);
    expect(t.text).toContain("管理者として招くのは Kaname で");
    expect(d(t)["open_url"]).toBe(OPEN);
    expect(d(await h.tool(w.mgr, "create_invitation_link", { scope_id: w.eg, role_key: "member" }))).toMatchObject({
      status: 403,
    });
    expect(await invites(w)).toBe(i0);
  });

  it("K1538-API-054 resend_invitation → 口と同じ 200・その宛てにもう 1 通・同じ日の 2 回目 → 409 E-INV-019・メールは増えない", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("p");
    const id = await invited(w, to);
    const t = await h.tool(w.admin, "resend_invitation", { id });
    expect(t.isError, t.text).toBe(false);
    expect(mailsTo(to)).toBe(2);
    const again = await h.tool(w.admin, "resend_invitation", { id });
    expect(d(again)).toMatchObject({ status: 409, code: "E-INV-019" });
    expect(again.text).toContain("今日もう送り直しました");
    expect(mailsTo(to)).toBe(2);
  });

  it("K1538-API-055 resend_invitation の対象の状態：取り消した E-INV-018・使われた E-INV-017・無い 404 E-INV-016 → メールは出ない", async () => {
    await h.ready();
    const w = await h.world();
    const r = addr("q");
    const revoked = await invited(w, r);
    await h.rows("update invitations set revoked_at = now() where id = $1", [revoked]);
    expect(d(await h.tool(w.admin, "resend_invitation", { id: revoked }))).toMatchObject({ code: "E-INV-018" });
    const u = addr("r");
    const used = await invited(w, u);
    await h.rows("update invitations set accepted_member_id = $2 where id = $1", [used, w.member.id]);
    expect(d(await h.tool(w.admin, "resend_invitation", { id: used }))).toMatchObject({ code: "E-INV-017" });
    const none = await h.tool(w.admin, "resend_invitation", { id: "00000000-0000-4000-8000-0000000000dd" });
    expect(d(none)).toMatchObject({ status: 404, code: "E-INV-016" });
    expect([mailsTo(r), mailsTo(u)]).toEqual([1, 1]);
  });

  it("K1538-API-056 revoke_invitation → revoked_at が付き list_workspace_members の招待中から消える・メールは出ない／2 回目 → 409 E-INV-018", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("s");
    const id = await invited(w, to);
    const t = await h.tool(w.admin, "revoke_invitation", { id });
    expect(t.isError, t.text).toBe(false);
    expect((await h.one<J>("select revoked_at from invitations where id = $1", [id]))["revoked_at"]).not.toBeNull();
    const r = await h.call(w.admin, "GET", "/workspace/members");
    expect(JSON.stringify(await h.json(r))).not.toContain(to);
    expect(mailsTo(to)).toBe(1);
    expect(d(await h.tool(w.admin, "revoke_invitation", { id }))).toMatchObject({ status: 409, code: "E-INV-018" });
  });

  it("K1538-API-057 守り：招く 4 つをマネージャー・メンバー・別の会社の管理者が呼ぶ → 403 か 404・この会社の招待は変わらずメールも出ない", async () => {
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

  it("K1538-API-058 記録：押して招いた証跡 invitation.created・送り直し・取り消し・リンクは「本人（Claude から）」の印で押した人／下書きだけでは証跡なし", async () => {
    await h.ready();
    const w = await h.world();
    await h.tool(w.admin, "invite_members", ask(w, [addr("u")]));
    expect(await h.audits(w.tenantId, "invitation.created")).toBe(0);
    await h.press(w.admin, await h.tool(w.admin, "invite_members", ask(w, [addr("v")])));
    const id = await invited(w, addr("w"));
    await h.tool(w.admin, "resend_invitation", { id });
    await h.tool(w.admin, "revoke_invitation", { id });
    await h.tool(w.admin, "create_invitation_link", { scope_id: w.eg, role_key: "member" });
    for (const a of ["invitation.created", "invitation.resend", "invitation.revoke", "invitation.link_created"])
      expect(await h.claudeAudits(w.tenantId, a), a).toBe(1);
  });

  it("K1538-API-059 失敗：押した時に DB が落ちる（invitations の insert）→ isError・503 E-PAGE-003・行もメールも 0・同じ下書きをもう一度押すと送れる", async () => {
    await h.ready();
    const w = await h.world();
    const to = addr("x");
    const draft = await h.tool(w.admin, "invite_members", ask(w, [to]));
    await h.breakOn("invitations", w.tenantId, "insert", async () => {
      const t = await h.press(w.admin, draft);
      expect(d(t)).toMatchObject({ status: 503, code: "E-PAGE-003" });
    });
    expect([mailsTo(to), await h.num("select count(*) as n from invitations where email = $1", [to])]).toEqual([0, 0]);
    const retry = await h.press(w.admin, draft);
    expect(retry.isError, retry.text).toBe(false);
    expect(mailsTo(to)).toBe(1);
  });
});
