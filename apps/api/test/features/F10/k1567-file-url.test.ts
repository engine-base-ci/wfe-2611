// K-1567「期限つきのファイルの住所に口の住所を付ける」の試験（本物の DB・置き場は本物のローカルの置き場・口の入口は createApp と契約の op・偽の画面のログイン。土台 me.harness.ts）。
//   行 ID（K1567-API-…）は 11_tickets/K-1567.md の表と 1 対 1。
//   直す所：口の答えを作る所（顔 avatar.ts・member-shape.ts／ロゴ logo.ts・settings.ts／請求書の PDF billing/read.ts／成果物 artifacts.ts／PC の資料 job-file.ts）が
//   置き場の関門の signUrl の道（/files/<ref>?exp=&sig=）に、共通の関数 filesUrl（packages/storage）で口の住所（config.baseUrl）と受け口の置き場所（/api/auth-ext）を付ける。
//   受け口 GET /api/auth-ext/files/:ref（apps/api/src/auth/agent.ts）は署名と期限で判定し、持ち主の関数 app.attachment_owner が顔・ロゴ・請求書の PDF の参照も引く。
//   受け口は agentRoutes をこの土台の置き場（h.store()）でそのまま立てて叩く（口の住所の頭 /api/auth-ext を外した道）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TenantContext } from "@kaname/db/context";
import { filesUrl, FILES_MOUNT, refOf } from "@kaname/storage";
import { describe, expect, it, vi } from "vitest";
import { agentRoutes } from "../../../src/auth/agent.js";
import { image, setupMe, type P } from "./me.harness.js";

const h = setupMe("me-avatar.ts", {
  extraHooks: ["me-profile.ts", "workspace-logo.ts", "workspace-settings.ts", "billing-read.ts"],
});
for (const op of ["uploadWorkspaceLogo", "getWorkspaceSettings", "updateWorkspace", "downloadInvoicePdf"])
  h.limits[op] = 10_000;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
/** me.harness の config.baseUrl（口の住所） */
const BASE = "https://api.kaname.test";
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46]);
type Row = Record<string, unknown>;

const ctxOf = (p: P): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member", stepUpAt: null });
const form = (bytes: Uint8Array, name = "face.png", type = "image/png") => {
  const fd = new FormData();
  fd.set("file", new File([bytes], name, { type }));
  return fd;
};
const data = async (r: Response): Promise<Row> => {
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  return (await h.json(r)).data as Row;
};
async function avatarUrl(p: P): Promise<string> {
  const d = await data(await h.call(p, "GET", "/me"));
  return String((d["member"] as { avatar: Row }).avatar["url"]);
}
async function putFace(p: P, bytes: Uint8Array): Promise<string> {
  const d = await data(await h.call(p, "POST", "/me/avatar", { form: form(bytes) }));
  return String((d["avatar"] as Row)["url"]);
}
async function putLogo(p: P, bytes: Uint8Array): Promise<string> {
  const d = await data(await h.call(p, "POST", "/workspace/logo", { form: form(bytes, "logo.png") }));
  return String((d["logo"] as Row)["url"]);
}
async function settingsLogo(p: P): Promise<Row> {
  const d = await data(await h.call(p, "GET", "/workspace"));
  return (d["workspace"] as { logo: Row }).logo;
}
const avatarRef = async (p: P) =>
  (await h.one<{ r: string | null }>("select avatar_ref as r from members where id = $1", [p.id])).r;
const logoRef = async (tenantId: string) =>
  (await h.one<{ r: string | null }>("select logo_ref as r from tenants where id = $1", [tenantId])).r;

/** 口の答えの url の形：口の住所の頭・受け口の置き場所・参照・署名 */
function expectApiFileUrl(url: string, ref: string): URL {
  const u = new URL(url);
  expect(u.origin, url).toBe(BASE);
  expect(u.pathname.startsWith(`${FILES_MOUNT}/files/`), url).toBe(true);
  expect(decodeURIComponent(u.pathname.slice(`${FILES_MOUNT}/files/`.length))).toBe(ref);
  const exp = Number(u.searchParams.get("exp"));
  const sig = String(u.searchParams.get("sig"));
  expect(h.store().verifySigned(ref, exp, sig)).toBe(true);
  return u;
}
/** 受け口（GET /api/auth-ext/files/:ref）を、この土台の置き場で立てて叩く */
async function open(url: string, now?: number): Promise<Response> {
  const u = new URL(url);
  const recv = agentRoutes({ appPool: h.f.pool, resolve: async () => null, objects: h.store(), baseUrl: BASE });
  const spy = now === undefined ? null : vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    return await recv.request(`http://localhost${u.pathname.slice(FILES_MOUNT.length)}${u.search}`);
  } finally {
    spy?.mockRestore();
  }
}
/** 受け口の証跡（object.get）のうち、その参照・その主の行の数 */
const GETS_SQL = [
  "select count(*) as n from audit_events",
  "where tenant_id = $1 and action = 'object.get' and target_id = $2 and actor_member_id = $3",
].join(" ");
const bytesOf = async (r: Response) => new Uint8Array(await r.arrayBuffer());
const gets = (tenantId: string, ref: string, actor: string) => h.num(GETS_SQL, [tenantId, ref, actor]);
/** 請求の月は試験ごとに分ける（同じ会社・同じ月に出した請求書は 1 枚・invoices_tenant_period_uq） */
let months = 0;
async function issuedInvoice(p: P, o: { deleted?: boolean; storeAs?: P } = {}): Promise<{ id: string; ref: string }> {
  const id = randomUUID();
  const owner = o.storeAs ?? p;
  const ref = refOf(owner.tenantId, randomUUID());
  months += 1;
  const month = `${2001 + Math.floor(months / 12)}-${String(1 + (months % 12)).padStart(2, "0")}`;
  await h.rows(
    `insert into invoices (id, tenant_id, period_start, period_end, amount, issued_at, due_on, status_id, pdf_ref, deleted_at)
     values ($1, $2, ($3 || '-01')::date, (($3 || '-01')::date + interval '1 month' - interval '1 day')::date, 16500,
             (($3 || '-01')::date + interval '1 month')::timestamptz, (($3 || '-01')::date + interval '2 month')::date,
             'issued', $4, case when $5 then now() end)`,
    [id, p.tenantId, month, ref, o.deleted ?? false],
  );
  const put = await h.store().put(ctxOf(owner), ref, PDF, { contentType: "application/pdf", retentionDays: null });
  expect(put.status).toBe("done");
  return { id, ref };
}
const pdfUrl = async (p: P, id: string): Promise<string> =>
  String((await data(await h.call(p, "GET", `/invoices/${id}/pdf`)))["url"]);

describe("K-1567 期限つきのファイルの住所（口の答え）", () => {
  it("K1567-API-001 顔を置く：201 の avatar.url は口の住所の頭（config.baseUrl）＋ /api/auth-ext/files/<avatar_ref>?exp=&sig= で、署名が通る。読み直した GET /me と表示の名前を直す PATCH /me の member.avatar.url も同じ形", async () => {
    await h.ready();
    const w = await h.world();
    const url = await putFace(w.member, image("png"));
    const ref = (await avatarRef(w.member))!;
    expectApiFileUrl(url, ref);
    expectApiFileUrl(await avatarUrl(w.member), ref);
    const name = `K1567 ${randomUUID().slice(0, 6)}`;
    const patched = await data(await h.call(w.member, "PATCH", "/me", { body: { name } }));
    expectApiFileUrl(String((patched["member"] as { avatar: Row }).avatar["url"]), ref);
  });

  it("K1567-API-003 ロゴ：置いた 201・設定を読む GET /workspace・名前を直す PATCH /workspace の 3 つの答えの logo.url が、どれも口の住所の頭＋ /api/auth-ext/files/<logo_ref>。受け口で開くと 200 で置いた中身", async () => {
    await h.ready();
    const w = await h.world();
    const png = image("png", 2048);
    const put = await putLogo(w.admin, png);
    const ref = (await logoRef(w.tenantId))!;
    expectApiFileUrl(put, ref);
    const read = await settingsLogo(w.admin);
    expect(read["kind"]).toBe("image");
    expectApiFileUrl(String(read["url"]), ref);
    const name = `K1567-${randomUUID().slice(0, 6)}`;
    const patched = await data(await h.call(w.admin, "PATCH", "/workspace", { body: { name } }));
    const renamed = (patched["workspace"] as { logo: Row }).logo;
    expectApiFileUrl(String(renamed["url"]), ref);
    const r = await open(String(read["url"]));
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(await bytesOf(r)).toEqual(png);
  });

  it("K1567-API-005 請求書の PDF（PDF の道を壊さない）：url は前と同じ形 `<口の住所>/api/auth-ext/files/<pdf_ref>?exp=&sig=`。受け口で開くと 200・application/pdf・置いた中身", async () => {
    await h.ready();
    const w = await h.world();
    const inv = await issuedInvoice(w.admin);
    const url = await pdfUrl(w.admin, inv.id);
    expect(url.startsWith(`${BASE}/api/auth-ext/files/${encodeURIComponent(inv.ref)}?exp=`)).toBe(true);
    expectApiFileUrl(url, inv.ref);
    const r = await open(url);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(await bytesOf(r)).toEqual(PDF);
  });

  it("K1567-API-007 署名を作れない（avatar_ref が別の会社の参照）：GET /me は 200・avatar は { kind: text, initial, url: null }（頭の無い道も口の住所だけの字も返さない）", async () => {
    await h.ready();
    const w = await h.world();
    const foreign = refOf(w.other.tenantId, randomUUID());
    await h.rows("update members set avatar_ref = $1 where id = $2", [foreign, w.member.id]);
    try {
      const r = await h.call(w.member, "GET", "/me");
      expect(r.status).toBe(200);
      const a = ((await h.json(r)).data!["member"] as { avatar: Row }).avatar;
      expect(a).toEqual({ kind: "text", initial: a["initial"], url: null });
      expect(typeof a["initial"]).toBe("string");
    } finally {
      await h.rows("update members set avatar_ref = null where id = $1", [w.member.id]);
    }
  });
});

describe("K-1567 受け口（GET /api/auth-ext/files/:ref）で開く", () => {
  it("K1567-API-002 顔の url を受け口で開く：200・content-type image/png・置いた PNG と同じ中身。証跡 object.get の主は url を受け取った本人（1 行増える）", async () => {
    await h.ready();
    const w = await h.world();
    const png = image("png", 1536);
    const url = await putFace(w.member, png);
    const ref = (await avatarRef(w.member))!;
    const before = await gets(w.tenantId, ref, w.member.id);
    const r = await open(url);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(await bytesOf(r)).toEqual(png);
    expect(await gets(w.tenantId, ref, w.member.id)).toBe(before + 1);
  });

  it("K1567-API-004 証跡 object.get の主は「その参照の url を最後に受け取った人」（D-192.9）：(a) 2 人目の管理者が受け取った url を開く (b) 1 人目が受け取った後に 2 人目が設定を開き、1 人目が自分の url を開く。どちらも 200・主は 2 人目・payload の actor_from は last_sign", async () => {
    await h.ready();
    const w = await h.world();
    await putLogo(w.admin, image("png"));
    const ref = (await logoRef(w.tenantId))!;
    const lastGet = async () =>
      (
        await h.one<{ a: string | null }>(
          "select payload->>'actor_from' as a from audit_events where tenant_id = $1 and action = 'object.get' and target_id = $2 order by created_at desc limit 1",
          [w.tenantId, ref],
        )
      ).a;
    // (a) 置いた人でなく、受け取った 2 人目が主
    const url2 = String((await settingsLogo(w.admin2))["url"]);
    const before = await gets(w.tenantId, ref, w.admin2.id);
    const r = await open(url2);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await gets(w.tenantId, ref, w.admin2.id)).toBe(before + 1);
    expect(await lastGet()).toBe("last_sign");
    // (b) 1 人目が受け取った url を、2 人目が後から受け取った後に 1 人目が開く：主は 2 人目（開いた人とずれる）
    const url1 = String((await settingsLogo(w.admin))["url"]);
    await settingsLogo(w.admin2);
    const mine = await gets(w.tenantId, ref, w.admin.id);
    const theirs = await gets(w.tenantId, ref, w.admin2.id);
    const r1 = await open(url1);
    expect(r1.status, await r1.clone().text()).toBe(200);
    expect(await gets(w.tenantId, ref, w.admin2.id)).toBe(theirs + 1);
    expect(await gets(w.tenantId, ref, w.admin.id)).toBe(mine);
    expect(await lastGet()).toBe("last_sign");
  });

  it("K1567-API-008 期限を過ぎた url（exp の 1 秒後に開く）：403 SIGNATURE_INVALID・中身を返さない", async () => {
    await h.ready();
    const w = await h.world();
    const url = await putFace(w.member, image("png"));
    const exp = Number(new URL(url).searchParams.get("exp"));
    const r = await open(url, (exp + 1) * 1000);
    expect(r.status).toBe(403);
    expect(((await r.json()) as Row)["code"]).toBe("SIGNATURE_INVALID");
  });

  it("K1567-API-009 署名を 1 字替えた url・参照だけを同じ会社のほかの人の顔に差し替えた url：どちらも 403 SIGNATURE_INVALID", async () => {
    await h.ready();
    const w = await h.world();
    const mine = new URL(await putFace(w.member, image("png")));
    await putFace(w.admin, image("png"));
    const theirs = (await avatarRef(w.admin))!;
    const sig = String(mine.searchParams.get("sig"));
    const bent = new URL(mine);
    bent.searchParams.set("sig", `${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`);
    const swapped = new URL(mine);
    swapped.pathname = `${FILES_MOUNT}/files/${encodeURIComponent(theirs)}`;
    for (const u of [bent, swapped]) {
      const r = await open(u.toString());
      expect(r.status, u.pathname).toBe(403);
      expect(((await r.json()) as Row)["code"]).toBe("SIGNATURE_INVALID");
    }
  });

  it("K1567-API-010 顔を文字に戻した後（reset=true）に前の url を開く：404 FILE_NOT_FOUND", async () => {
    await h.ready();
    const w = await h.world();
    const url = await putFace(w.member, image("png"));
    const fd = new FormData();
    fd.set("reset", "true");
    expect((await h.call(w.member, "POST", "/me/avatar", { form: fd })).status).toBe(201);
    const r = await open(url);
    expect(r.status).toBe(404);
    expect(((await r.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
  });

  it("K1567-API-011 ロゴを置き替えた後：前のロゴの url は 404 FILE_NOT_FOUND・新しいロゴの url は 200", async () => {
    await h.ready();
    const w = await h.world();
    const old = await putLogo(w.admin, image("png"));
    const next = await putLogo(w.admin, image("webp"));
    const a = await open(old);
    expect(a.status).toBe(404);
    expect(((await a.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
    expect((await open(next)).status).toBe(200);
  });

  it("K1567-API-012 url を出した後に請求書を消した（invoices.deleted_at）：その url は 404 FILE_NOT_FOUND", async () => {
    await h.ready();
    const w = await h.world();
    const inv = await issuedInvoice(w.admin);
    const url = await pdfUrl(w.admin, inv.id);
    await h.rows("update invoices set deleted_at = now() where id = $1", [inv.id]);
    const r = await open(url);
    expect(r.status).toBe(404);
    expect(((await r.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
  });

  it("K1567-API-013 署名は正しいが、どの持ち主（資料・成果物の版・顔・ロゴ・請求書の PDF）にも載っていない参照：404 FILE_NOT_FOUND", async () => {
    await h.ready();
    const w = await h.world();
    const ref = refOf(w.tenantId, randomUUID());
    expect((await h.store().put(ctxOf(w.admin), ref, image("png"), { retentionDays: null })).status).toBe("done");
    const s = await h.store().signUrl(ctxOf(w.admin), ref, 600);
    expect(s.status).toBe("done");
    if (s.status !== "done") return;
    const r = await open(filesUrl(BASE, s.value.url));
    expect(r.status).toBe(404);
    expect(((await r.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
  });

  it("K1567-API-015 顔の参照は在るが置き場の実体が無い：404 FILE_NOT_FOUND（500 にしない）", async () => {
    await h.ready();
    const w = await h.world();
    const url = await putFace(w.member, image("png"));
    const ref = (await avatarRef(w.member))!;
    expect((await h.store().delete(ctxOf(w.member), ref)).status).toBe("done");
    const r = await open(url);
    expect(r.status).toBe(404);
    expect(((await r.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
  });

  it("K1567-API-016 他社の名前空間の参照が自社の顔・請求書の PDF の行に載っても、他社の正しい署名の url は受け口で 404 FILE_NOT_FOUND・中身を返さない・他社の object.get も自社の object.denied も増えない", async () => {
    await h.ready();
    const w = await h.world();
    const face = refOf(w.other.tenantId, randomUUID());
    const secret = image("png", 1024);
    expect((await h.store().put(ctxOf(w.outsider), face, secret, { retentionDays: null })).status).toBe("done");
    const inv = await issuedInvoice(w.admin, { storeAs: w.outsider });
    await h.rows("update members set avatar_ref = $1 where id = $2", [face, w.member.id]);
    const count = (tenantId: string, action: string, ref: string) =>
      h.num("select count(*) as n from audit_events where tenant_id = $1 and action = $2 and target_id = $3", [
        tenantId,
        action,
        ref,
      ]);
    try {
      for (const [ref, body] of [
        [face, secret],
        [inv.ref, PDF],
      ] as const) {
        const s = await h.store().signUrl(ctxOf(w.outsider), ref, 600);
        expect(s.status).toBe("done");
        if (s.status !== "done") return;
        const otherGets = await count(w.other.tenantId, "object.get", ref);
        const ownDenied = await count(w.tenantId, "object.denied", ref);
        const r = await open(filesUrl(BASE, s.value.url));
        expect(r.status, ref).toBe(404);
        expect(r.headers.get("content-type") ?? "").not.toMatch(/image|pdf/);
        expect(await bytesOf(r.clone())).not.toEqual(body);
        expect(((await r.json()) as Row)["code"]).toBe("FILE_NOT_FOUND");
        expect(await count(w.other.tenantId, "object.get", ref)).toBe(otherGets);
        expect(await count(w.tenantId, "object.denied", ref)).toBe(ownDenied);
      }
    } finally {
      await h.rows("update members set avatar_ref = null where id = $1", [w.member.id]);
    }
  });
});

describe("K-1567 共通の関数 filesUrl と同じ形の所", () => {
  it("K1567-API-006 filesUrl：口の住所の末尾の / の有り無しで同じ字・画面と同じ住所（開発の形）でも頭を付ける・口の住所が空なら道のまま", () => {
    const path = "/files/tenants%2Fa%2Fb?exp=1&sig=s";
    const api = "http://localhost:3001/api/auth-ext/files/tenants%2Fa%2Fb?exp=1&sig=s";
    const web = "http://localhost:3123/api/auth-ext/files/tenants%2Fa%2Fb?exp=1&sig=s";
    expect(filesUrl("http://localhost:3001", path)).toBe(api);
    expect(filesUrl("http://localhost:3001/", path)).toBe(api);
    expect(filesUrl("http://localhost:3123", path)).toBe(web);
    expect(filesUrl("", path)).toBe(path);
    expect(filesUrl(undefined, path)).toBe(path);
    expect(FILES_MOUNT).toBe("/api/auth-ext");
  });

  it("K1567-API-014 apps/api/src で signUrl を呼ぶファイル（包むだけの hooks/billing-read.ts を除く）は 7 つで、どれも filesUrl を通す", () => {
    const files = (readdirSync(join(ROOT, "apps/api/src"), { recursive: true }) as string[])
      .map((f) => `apps/api/src/${f.split("\\").join("/")}`)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => f !== "apps/api/src/hooks/billing-read.ts")
      .filter((f) => /\.signUrl\(/.test(readFileSync(join(ROOT, f), "utf8")))
      .sort();
    const want = [
      "apps/api/src/auth/artifacts.ts",
      "apps/api/src/features/F10/me/avatar.ts",
      "apps/api/src/features/F10/me/member-shape.ts",
      "apps/api/src/features/F10/workspace/logo.ts",
      "apps/api/src/features/F10/workspace/settings.ts",
      "apps/api/src/features/F12/billing/read.ts",
      "apps/api/src/features/F5/delegate/job-file.ts",
    ];
    expect(files).toEqual([...want].sort());
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), "utf8");
      expect(src, f).toMatch(/\bfilesUrl\(/);
      expect(src, f).not.toMatch(/\/api\/auth-ext\$\{/);
    }
  });
});
