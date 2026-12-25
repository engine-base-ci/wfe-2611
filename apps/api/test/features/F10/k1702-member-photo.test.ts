// K-1702（T-67）：getMember の写真（member.photo_url）。置き場は本物のローカルの置き場（me.harness.ts）。url は自分の情報（GET /me）と同じ期限つきの住所
import { randomUUID } from "node:crypto";
import { refOf } from "@kaname/storage";
import { describe, expect, it } from "vitest";
import { image, setupMe } from "./me.harness.js";

const h = setupMe("me-avatar.ts", { extraHooks: ["me-profile.ts", "f10-admin.ts"] });

describe("K-1702 メンバーの 1 人の写真（getMember）", () => {
  it("K1702-API-005 写真がある人だけ photo_url が付き、置き場の参照（avatar_ref）は答えに出ない。写真が無い人・別の会社の参照が入っている人には鍵が無い", async () => {
    await h.ready();
    const w = await h.world();
    const memberOf = async (id: string): Promise<Record<string, unknown>> => {
      const r = await h.call(w.admin, "GET", `/members/${id}`);
      expect(r.status, await r.clone().text()).toBe(200);
      return (await h.json(r)).data!["member"] as Record<string, unknown>;
    };
    expect(await memberOf(w.member.id)).not.toHaveProperty("photo_url");
    const fd = new FormData();
    fd.set("file", new File([image("png")], "face.png", { type: "image/png" }));
    const put = await h.call(w.member, "POST", "/me/avatar", { form: fd });
    expect(put.status, await put.clone().text()).toBe(201);
    const m = await memberOf(w.member.id);
    expect(String(m["photo_url"])).toMatch(/\/api\/auth-ext\/files\/.+\?exp=\d+&sig=/);
    expect(m).not.toHaveProperty("avatar_ref");
    await h.rows("update members set avatar_ref = $1 where id = $2", [
      refOf(w.other.tenantId, randomUUID()),
      w.member.id,
    ]);
    expect(await memberOf(w.member.id)).not.toHaveProperty("photo_url");
  });
});
