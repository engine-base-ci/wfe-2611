// 試験の道具：招待を契約の口（acceptInvitation・POST /api/v1/auth/invitations/:token/accept・K-332）で受け、使える担当者にする（K-337 が前の道すじから移した）。
//   受諾は今の版の規約に同意したことにする（K-332）。入り方を 1 つ持つ人にして「付けるまで進めない」の印を下ろす（段 2 の K-321 の addTestEntry と同じ「試験の鍵」。
//   パスキーの表・印の列がまだ無ければ何もしない）。答えに人の id は入らないので、名前で引く
import type pg from "pg";

interface AppLike {
  request: (url: string, init?: RequestInit) => Response | Promise<Response>;
}

export async function joinByInvitation(
  app: AppLike,
  admin: pg.Pool,
  token: string,
  name: string,
  password: string,
): Promise<{ token: string; member_id: string }> {
  const r = await app.request(`http://localhost/api/v1/auth/invitations/${encodeURIComponent(token)}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, password }),
  });
  if (r.status !== 201) throw new Error(`招待の受諾が ${r.status}：${await r.text()}`);
  const d = ((await r.json()) as { data: { token: string; workspace_id: string } }).data;
  const m = await admin.query<{ id: string; auth_user_id: string }>(
    "select id, auth_user_id from members where tenant_id = $1 and display_name = $2 and deleted_at is null order by created_at desc limit 1",
    [d.workspace_id, name],
  );
  const me = m.rows[0];
  if (!me) throw new Error(`受諾した人が見つからない：${name}`);
  const t = await admin.query<{ t: string | null }>("select to_regclass('kaname_auth.passkey')::text as t");
  if (t.rows[0]?.t)
    await admin.query(
      `insert into kaname_auth.passkey (id, name, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp", transports, "createdAt")
       values (gen_random_uuid()::text, '試験の鍵', 'test-entry', $1, 'test-entry-' || gen_random_uuid()::text, 0, 'singleDevice', false, 'internal', now())`,
      [me.auth_user_id],
    );
  const col = await admin.query(
    "select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sessions' and column_name = 'mfa_pending'",
  );
  if (col.rowCount) await admin.query("update sessions set mfa_pending = false where member_id = $1", [me.id]);
  return { token: d.token, member_id: me.id };
}
