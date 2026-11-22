// K-950 問い合わせの添付を上げる（uploadInquiryAttachment・POST /api/v1/inquiries/attachments）と、上げる先の受け口
//   （PUT /api/uploads/inquiry/:token・apps/api/src/features/F12/inquiries/upload-route.ts・契約の口の外）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   答えの形は K-948 の InquiryAttachmentUpload（id・upload_url・expires_at）。受け口は中身の頭を名乗った種類と照らし、大きさを確かめてから
//   関門 C4（ObjectStore.put）に置く（D-156.11・D-156.26：1 つ 10MB・画像と PDF と zip）。1MB の送る量の守り（op.ts）は通らない
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { startInquiries, isFlat, API_BASE, type Inquiries, type World } from "./inquiry.harness.js";

let t: Inquiries;
let w: World;

beforeAll(async () => {
  t = await startInquiries("k950", ["inquiry-upload", "inquiry-create"]);
  w = await t.world("山口商事");
});
afterAll(async () => {
  await t.close();
});

const MB = 1024 * 1024;
const HEAD: Record<string, number[]> = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff, 0xe0],
  "image/gif": [...Buffer.from("GIF89a")],
  "image/webp": [...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")],
  "application/pdf": [...Buffer.from("%PDF-1.7")],
  "application/zip": [0x50, 0x4b, 0x03, 0x04],
};
/** 名乗った種類の頭で始まる size バイトの中身 */
const file = (type: string, size: number): Buffer => {
  const b = Buffer.alloc(size, 0x20);
  Buffer.from(HEAD[type]!).copy(b);
  return b;
};
const start = (o: Record<string, unknown> = {}, who = w.asker) =>
  t.call(who, "POST", "/inquiries/attachments", {
    name: "画面の写し.png",
    content_type: "image/png",
    size: 2 * MB,
    ...o,
  });
const tokenOf = (url: string): string => url.slice(url.lastIndexOf("/") + 1);
const put = async (url: string, body: Buffer, type = "image/png") =>
  (await t.upload()).request(`/inquiry/${tokenOf(url)}`, {
    method: "PUT",
    headers: { "content-type": type },
    body,
  });
const begin = async (o: Record<string, unknown> = {}) => {
  const r = await start(o);
  expect(r.status).toBe(201);
  return (await t.json(r)).data as { id: string; upload_url: string; expires_at: string };
};
const att = (id: string) =>
  t.row<Record<string, unknown>>(
    "select owner_type, owner_id, uploaded_by, name, mime, size, scanned_at, storage_ref, upload_token_hash, upload_expires_at from attachments where id = $1",
    [id],
  );

describe("K-950 上げる先を求める", () => {
  it("K950-API-001 201 で 3 欄。添付の行は本人・問い合わせ用・まだ検査していない。印は写しの hash だけを持ち、期限は 10 分", async () => {
    const r = await start();
    expect(r.status).toBe(201);
    const d = (await t.json(r)).data as Record<string, string>;
    expect(Object.keys(d).sort()).toEqual(["expires_at", "id", "upload_url"]);
    expect(d["upload_url"]!.startsWith(`${API_BASE}/api/uploads/inquiry/`)).toBe(true);
    const token = tokenOf(d["upload_url"]!);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const a = await att(d["id"]!);
    expect(a).toMatchObject({
      owner_type: "inquiry",
      owner_id: null,
      uploaded_by: w.asker.id,
      name: "画面の写し.png",
      mime: "image/png",
      scanned_at: null,
      storage_ref: null,
      upload_token_hash: createHash("sha256").update(token).digest("hex"),
    });
    expect(Number(a!["size"])).toBe(2 * MB);
    const left = new Date(String(a!["upload_expires_at"])).getTime() - Date.now();
    expect(left).toBeGreaterThan(9 * 60e3);
    expect(left).toBeLessThanOrEqual(10 * 60e3 + 5e3);
    expect(new Date(d["expires_at"]!).getTime()).toBe(new Date(String(a!["upload_expires_at"])).getTime());
  });

  it("K950-API-002 種類は 6 つ・大きさは 1〜10485760。ほかの種類・0・10MB を 1 バイト超える大きさは 422 で行を作らない", async () => {
    for (const type of Object.keys(HEAD)) expect((await start({ content_type: type })).status, type).toBe(201);
    const before = await t.n("select count(*) as n from attachments where uploaded_by = $1", [w.asker.id]);
    expect((await start({ content_type: "text/html" })).status).toBe(422);
    expect((await start({ size: 0 })).status).toBe(422);
    expect((await start({ size: 10 * MB + 1 })).status).toBe(422);
    expect((await start({ size: 10 * MB })).status).toBe(201);
    expect(await t.n("select count(*) as n from attachments where uploaded_by = $1", [w.asker.id])).toBe(before + 1);
  });

  it("K950-API-003 名前は前後の空白と道の区切り（/ と \\）の前を落として残す。落として空なら「ファイル」", async () => {
    const a = await begin({ name: "  ../../secret/画面.png " });
    expect((await att(a.id))!["name"]).toBe("画面.png");
    const b = await begin({ name: "C:\\Users\\tanaka\\ログ.zip", content_type: "application/zip" });
    expect((await att(b.id))!["name"]).toBe("ログ.zip");
    const c = await begin({ name: "dir/" });
    expect((await att(c.id))!["name"]).toBe("ファイル");
  });

  it("K950-API-004 先方の権限の人は 403・ログインしていないと 401 で、どちらも行を作らない", async () => {
    const before = await t.n("select count(*) as n from attachments where tenant_id = $1", [w.tenantId]);
    expect((await start({}, w.guest)).status).toBe(403);
    expect(
      (await t.call(null, "POST", "/inquiries/attachments", { name: "a.png", content_type: "image/png", size: 10 }))
        .status,
    ).toBe(401);
    expect(await t.n("select count(*) as n from attachments where tenant_id = $1", [w.tenantId])).toBe(before);
  });

  it("K950-API-005 DB が落ちると 503 E-PAGE-003 で行を作らない", async () => {
    const restore = await t.breakWrites("attachments");
    const before = await t.n("select count(*) as n from attachments where tenant_id = $1", [w.tenantId]);
    try {
      const r = await start();
      expect(r.status).toBe(503);
      expect((await t.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await restore();
    }
    expect(await t.n("select count(*) as n from attachments where tenant_id = $1", [w.tenantId])).toBe(before);
  });
});

describe("K-950 上げる先の受け口（PUT）", () => {
  it("K950-UP-001 2MB の画像を上げると 200 で id と大きさ。検査の印と置き場が入り、置き場から同じ中身が読め、印は消える", async () => {
    const a = await begin();
    const body = file("image/png", 2 * MB);
    const r = await put(a.upload_url, body);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { data: unknown }).data).toEqual({ id: a.id, size: 2 * MB });
    const row = await att(a.id);
    expect(row!["scanned_at"]).not.toBeNull();
    expect(String(row!["storage_ref"])).toMatch(new RegExp(`^tenants/${w.tenantId}/[0-9a-f-]{36}$`));
    expect(row!["upload_token_hash"]).toBeNull();
    const g = await t.objects.get(
      { tenantId: w.tenantId, userId: w.asker.id, role: "member", stepUpAt: null },
      String(row!["storage_ref"]),
    );
    expect(g.status).toBe("done");
    expect(g.status === "done" && Buffer.from(g.value.body).equals(body)).toBe(true);
    expect(g.status === "done" && g.value.meta.contentType).toBe("image/png");
  });

  it("K950-UP-002 6 つの種類は、それぞれの頭で始まる中身なら通る", async () => {
    for (const type of Object.keys(HEAD)) {
      const a = await begin({ content_type: type, size: 64 });
      expect((await put(a.upload_url, file(type, 64), type)).status, type).toBe(200);
    }
  });

  it("K950-UP-003 中身の頭が名乗った種類と違う（png と名乗って PDF・ただの文字）と 415 E-INQ-003 で置かず、行は検査前のまま", async () => {
    for (const body of [file("application/pdf", 64), Buffer.alloc(64, 0x41)]) {
      const a = await begin({ size: 64 });
      const r = await put(a.upload_url, body);
      expect(r.status).toBe(415);
      expect(((await r.json()) as Record<string, unknown>)["code"]).toBe("E-INQ-003");
      const row = await att(a.id);
      expect(row!["scanned_at"]).toBeNull();
      expect(row!["storage_ref"]).toBeNull();
    }
  });

  it("K950-UP-004 中身の大きさが名乗った大きさと違うと 400 E-INQ-004・10MB を超えると読むのをやめて 413 E-INQ-004。どちらも置かない", async () => {
    const a = await begin({ size: 100 });
    const r = await put(a.upload_url, file("image/png", 99));
    expect(r.status).toBe(400);
    expect(((await r.json()) as Record<string, unknown>)["code"]).toBe("E-INQ-004");
    const b = await begin({ size: 10 * MB });
    const r2 = await put(b.upload_url, file("image/png", 10 * MB + 1));
    expect(r2.status).toBe(413);
    expect(((await r2.json()) as Record<string, unknown>)["code"]).toBe("E-INQ-004");
    for (const id of [a.id, b.id]) expect((await att(id))!["storage_ref"]).toBeNull();
  });

  it("K950-UP-005 印が違う・期限が切れた・消した添付は 404（欄・details なし）で置かない", async () => {
    const ok = await begin({ size: 64 });
    const bad = await put(`${API_BASE}/api/uploads/inquiry/${"A".repeat(43)}`, file("image/png", 64));
    expect(bad.status).toBe(404);
    expect(isFlat((await bad.json()) as Record<string, unknown>)).toBe(true);
    const late = await begin({ size: 64 });
    await t.f.admin.query("update attachments set upload_expires_at = now() - interval '1 second' where id = $1", [
      late.id,
    ]);
    expect((await put(late.upload_url, file("image/png", 64))).status).toBe(404);
    const gone = await begin({ size: 64 });
    await t.f.admin.query("update attachments set deleted_at = now() where id = $1", [gone.id]);
    expect((await put(gone.upload_url, file("image/png", 64))).status).toBe(404);
    for (const id of [late.id, gone.id]) expect((await att(id))!["storage_ref"]).toBeNull();
    expect((await att(ok.id))!["storage_ref"]).toBeNull();
  });

  it("K950-UP-006 同じ印で 2 回目は 404 で、1 回目の置き場は変わらない（印は 1 回だけ）", async () => {
    const a = await begin({ size: 64 });
    expect((await put(a.upload_url, file("image/png", 64))).status).toBe(200);
    const ref = (await att(a.id))!["storage_ref"];
    expect((await put(a.upload_url, file("image/png", 64))).status).toBe(404);
    expect((await att(a.id))!["storage_ref"]).toBe(ref);
  });

  it("K950-UP-007 同じ印で同時に 2 回上げても、置き場に入るのは 1 回だけ（片方 200・片方 404・受けた記録は 1 行）", async () => {
    const a = await begin({ size: 64 });
    const rs = await Promise.all([put(a.upload_url, file("image/png", 64)), put(a.upload_url, file("image/png", 64))]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(
      await t.n("select count(*) as n from audit_events where action = 'inquiry_attachment.put' and target_id = $1", [
        a.id,
      ]),
    ).toBe(1);
  });

  it("K950-UP-008 置いた後に DB の書き込みが落ちると 503 E-PAGE-003・行は検査前のまま・置いた物は消す（後片付け）", async () => {
    const a = await begin({ size: 64 });
    const audits = (action: string) =>
      t.f.admin
        .query<{ r: string }>("select target_id::text as r from audit_events where tenant_id = $1 and action = $2", [
          w.tenantId,
          action,
        ])
        .then((x) => new Set(x.rows.map((y) => y.r)));
    const puts0 = await audits("object.put");
    const restore = await t.breakWrites("attachments");
    let r: Response;
    try {
      r = await put(a.upload_url, file("image/png", 64));
    } finally {
      await restore();
    }
    expect(r.status).toBe(503);
    expect(((await r.json()) as Record<string, unknown>)["code"]).toBe("E-PAGE-003");
    const row = await att(a.id);
    expect(row!["storage_ref"]).toBeNull();
    expect(row!["scanned_at"]).toBeNull();
    const added = [...(await audits("object.put"))].filter((x) => !puts0.has(x));
    expect(added).toHaveLength(1);
    expect((await audits("object.delete")).has(added[0]!)).toBe(true);
    const g = await t.objects.get(
      { tenantId: w.tenantId, userId: w.asker.id, role: "member", stepUpAt: null },
      added[0]!,
    );
    expect(g.status).not.toBe("done");
  });

  it("K950-UP-009 記録：置いたときに関門 C4 の object.put（置き場の参照・大きさ）と、受けた記録 inquiry_attachment.put（添付の id）が 1 行ずつ。名前は入れない", async () => {
    const a = await begin({ name: "秘密の名前 P3.png", size: 64 });
    expect((await put(a.upload_url, file("image/png", 64))).status).toBe(200);
    const ref = String((await att(a.id))!["storage_ref"]);
    const e = await t.row<{ c: string; p: Record<string, unknown> }>(
      "select choke_point_id as c, payload as p from audit_events where action = 'object.put' and target_id::text = $1",
      [ref],
    );
    expect(e!.c).toBe("C4");
    expect(Number(e!.p["size"])).toBe(64);
    const mine = await t.row<{ c: string; p: Record<string, unknown> }>(
      "select choke_point_id as c, payload as p from audit_events where action = 'inquiry_attachment.put' and target_id = $1",
      [a.id],
    );
    expect(mine!.c).toBe("C4");
    expect(JSON.stringify(e!.p) + JSON.stringify(mine!.p)).not.toContain("P3");
  });

  it("K950-UP-010 上げた添付は問い合わせに付けられ（K-949 の口）、上げる前の添付は付けられない（409 E-INQ-001）", async () => {
    const before = await begin({ size: 64 });
    const r0 = await t.call(w.asker, "POST", "/inquiries", {
      topic: "trouble",
      title: "写しを付けた",
      body: "見てください",
      attachment_ids: [before.id],
    });
    expect(r0.status).toBe(409);
    expect((await put(before.upload_url, file("image/png", 64))).status).toBe(200);
    const r1 = await t.call(w.asker, "POST", "/inquiries", {
      topic: "trouble",
      title: "写しを付けた",
      body: "見てください",
      attachment_ids: [before.id],
    });
    expect(r1.status).toBe(201);
  });
});
