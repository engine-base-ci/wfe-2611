// 今のログインの印（部品のセッションの id と利用者の id）を、入口と同じ `auth.api.getSession` で引く（K-1916・K-1917 の 2 つの口が使う）。
//   解けない・どちらかが空なら null（口は 401 を返す）
import type { Auth } from "@kaname/auth";
import type { HookArgs } from "../../../contract/deps.js";

export interface Login {
  /** 部品のセッションの id（今の端末） */
  sid: string;
  /** 部品の利用者の id（同じログイン） */
  userId: string;
}

export async function loginOf(auth: Auth, a: HookArgs): Promise<Login | null> {
  const s = await auth.api.getSession({ headers: a.c.req.raw.headers });
  const sid = s?.session.id ?? "";
  const userId = s?.user.id ?? "";
  return !s || sid === "" || userId === "" ? null : { sid, userId };
}
