// v1.0.6.1 K-1566「画面の役の表（lib/auth/role.tsx の ROLE_OF）に member・manager が無く、知らない role_id を管理者（R1・R2）に倒す」の単体の試験（ブラウザなし）。
//   行 ID（K1566-UN-…）は 11_tickets/K-1566.md の行の表と 1 対 1。
//   役の表（rolesOfRoleId）・自分の役（useMyRoles）・見えない画面の門（RequireRole）を、自分のことの口（/me）の答えを差し替えて確かめる。
//   role.tsx が読む重い物（next/link・部品・外枠の置き場・/me の問い合わせ・セッション）だけを差し替え、役の表と画面の道の表（nav.legacy・nav）は本物を使う。
//   役で見分ける画面の値（settings-page.tsx の ADMIN_ROLES ほか）は、その画面のファイルの字を読んで照らす（画面の値が替われば一緒に見る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface MeState {
  isPending: boolean;
  isError?: boolean;
  data: { role_id: string | null } | undefined;
}
const st = vi.hoisted(() => ({
  session: { user: { id: "u1" } } as unknown,
  me: { isPending: false, data: { role_id: "owner" } } as MeState,
  queried: [] as { enabled?: boolean }[],
}));

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return {
    default: ({ href, children }: { href: string; children?: unknown }) => h("a", { href }, children as never),
  };
});
vi.mock("@/components/ui", async () => {
  const { createElement: h } = await import("react");
  return { Button: ({ children }: { children?: unknown }) => h("button", null, children as never) };
});
vi.mock("@/features/F4/create-ticket/shell-host", async () => {
  const { createElement: h, Fragment } = await import("react");
  return { NoShell: ({ children }: { children?: unknown }) => h(Fragment, null, children as never) };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: (o: { enabled?: boolean }) => {
    st.queried.push(o);
    return st.me;
  },
}));
vi.mock("@/lib/auth/ext", () => ({ me: async () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ session: st.session }) }));
vi.mock("@/lib/pending-route", () => ({ pendingRoute: (p: string) => p }));

import { RequireRole, navRoleOfRoleId, rolesOfRoleId, useMyRoles } from "@/lib/auth/role";
import { NAV as LEGACY, type ScreenId } from "@/lib/nav.legacy";
import { NAV } from "@/lib/nav";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN = ["R1", "R2"];

/** 画面のファイルの「const <名前> = [ … ]」か「const <名前> = "…"」の役の値を読む */
function rolesIn(file: string, name: string): string[] {
  const src = readFileSync(join(WEB, file), "utf8");
  const arr = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(src);
  if (arr) return [...arr[1]!.matchAll(/"(R\d)"/g)].map((m) => m[1]!);
  const one = new RegExp(`const ${name} = "(R\\d)"`).exec(src);
  if (one) return [one[1]!];
  throw new Error(`${file} に ${name} が無い`);
}
const sees = (roleId: string | null, allowed: readonly string[]): boolean =>
  rolesOfRoleId(roleId).some((r) => allowed.includes(r));

function meIs(roleId: string | null): void {
  st.session = { user: { id: "u1" } };
  st.me = { isPending: false, data: { role_id: roleId } };
}
/** 門を描いた HTML（字と式の間に React が入れる注釈 <!-- --> は外して読む） */
const gate = (screen: ScreenId): string =>
  renderToString(createElement(RequireRole, { screen, children: createElement("p", { id: "k1566-body" }, "中身") })).replace(
    /<!-- -->/g,
    "",
  );

beforeEach(() => {
  st.queried.length = 0;
  meIs("owner");
});

describe("役の表（rolesOfRoleId）", () => {
  it("K1566-UN-001 決まった値：owner・admin は R1・R2、manager・member・staff は R3、viewer は R4、ops は R6、requester（ゲスト）は空", () => {
    const want: [string, string[]][] = [
      ["owner", ["R1", "R2"]],
      ["admin", ["R1", "R2"]],
      ["manager", ["R3"]],
      ["member", ["R3"]],
      ["staff", ["R3"]],
      ["viewer", ["R4"]],
      ["ops", ["R6"]],
      ["requester", []],
    ];
    for (const [id, roles] of want) expect(rolesOfRoleId(id), id).toEqual(roles);
  });
  it("K1566-UN-002 知らない値と表記の揺れ（unknown-role・空の字・MEMBER・前後に空白の member・Manager）は空で、管理者（R1・R2）に倒さない", () => {
    for (const id of ["unknown-role", "", "MEMBER", " member", "member ", "Manager"]) {
      expect(rolesOfRoleId(id), JSON.stringify(id)).toEqual([]);
      expect(sees(id, ADMIN), JSON.stringify(id)).toBe(false);
    }
  });
  it("K1566-UN-003 物の作りに元から在る名前（constructor・toString・__proto__・hasOwnProperty）は空の配列で、落ちない。返した配列を書き換えても次の答えは変わらない", () => {
    for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      const r = rolesOfRoleId(id);
      expect(Array.isArray(r), id).toBe(true);
      expect(r, id).toEqual([]);
    }
    const first = rolesOfRoleId("member");
    first.push("R1");
    expect(rolesOfRoleId("member")).toEqual(["R3"]);
  });
  it("K1566-UN-004 role_id が無い（null・undefined）人は今のまま owner と同じ R1・R2（決める人に聞く所）。useMyRoles も /me の role_id null で R1・R2", () => {
    expect(rolesOfRoleId(null)).toEqual(["R1", "R2"]);
    expect(rolesOfRoleId(undefined)).toEqual(["R1", "R2"]);
    meIs(null);
    expect(useMyRoles()).toEqual({ roles: ["R1", "R2"], isGuest: false });
  });
});

describe("役で見分ける画面（メンバー・マネージャーで見え方が変わる所）", () => {
  it("K1566-UN-005 画面の役の値と合わせると、member・manager は管理者の画面（チケットの設定・メンバーの一覧・メンバーの 1 人・AI のつなぎ・節目を作る）に入れず、owner・admin は入れる。会社の設定は viewer だけを止め、member・manager は止めない", () => {
    const adminOnly: [string, string][] = [
      ["features/F9/settings/settings-page.tsx", "ADMIN_ROLES"],
      ["features/F10/invite/members-page.tsx", "CAN_SEE"],
      ["features/F10/member/member-page.tsx", "ADMIN_ROLES"],
      ["features/F10/ai/ws-ai-screen.tsx", "ADMIN_ROLE"],
      ["features/F4/create-ticket/create-masters.ts", "ADMIN_ROLES"],
    ];
    for (const [file, name] of adminOnly) {
      const allowed = rolesIn(file, name);
      for (const id of ["member", "manager"]) expect(sees(id, allowed), `${id} × ${file}`).toBe(false);
      for (const id of ["owner", "admin"]) expect(sees(id, allowed), `${id} × ${file}`).toBe(true);
    }
    const blocked = rolesIn("features/F10/ws/settings-screen.tsx", "NO_SETTINGS_ROLE");
    expect(sees("viewer", blocked)).toBe(true);
    for (const id of ["member", "manager", "owner"]) expect(sees(id, blocked), id).toBe(false);
  });
  it("K1566-UN-006 画面の道の表と合わせると、member・manager は R1・R2 だけの画面（members・member-detail・credentials・company-settings・billing・audit・export・account-close）を見られず、today・tasks・approvals・account とナレッジ（knowledge）は見られる。viewer はナレッジを見られない", () => {
    for (const id of ["member", "manager"]) {
      for (const sc of [
        "members",
        "member-detail",
        "credentials",
        "company-settings",
        "billing",
        "audit",
        "export",
        "account-close",
      ] as const)
        expect(sees(id, LEGACY.screens[sc].roles), `${id} × ${sc}`).toBe(false);
      for (const sc of ["today", "tasks", "approvals", "account"] as const)
        expect(sees(id, LEGACY.screens[sc].roles), `${id} × ${sc}`).toBe(true);
      expect(sees(id, NAV.screens.knowledge.roles), `${id} × knowledge`).toBe(true);
    }
    expect(sees("viewer", NAV.screens.knowledge.roles)).toBe(false);
  });
});

describe("見えない画面の門（RequireRole）", () => {
  it("K1566-UN-007 /me の role_id が member・manager の人が R1・R2 だけの画面（members・credentials）を開くと「この権限では見えない」と「この画面は「メンバー」です。いまの権限では開けません。」・戻る先 /today で、中身を描かない。owner・admin は中身を描き、門の字は出ない", () => {
    for (const id of ["member", "manager"]) {
      meIs(id);
      const html = gate("members");
      expect(html, id).toContain("この権限では見えない");
      expect(html, id).toContain("この画面は「メンバー」です。いまの権限では開けません。");
      expect(html, id).toContain('href="/today"');
      expect(html, id).not.toContain("k1566-body");
      expect(gate("credentials"), id).toContain("この権限では見えない");
    }
    for (const id of ["owner", "admin"]) {
      meIs(id);
      const html = gate("members");
      expect(html, id).toContain("k1566-body");
      expect(html, id).not.toContain("この権限では見えない");
    }
  });
  it("K1566-UN-008 /me の role_id が知らない値（unknown-role）の人も members で「この権限では見えない」・中身なし。ゲスト（requester）は戻る先が /portal（K-877 のまま）", () => {
    meIs("unknown-role");
    expect(useMyRoles()).toEqual({ roles: [], isGuest: false });
    const html = gate("members");
    expect(html).toContain("この権限では見えない");
    expect(html).not.toContain("k1566-body");
    meIs("requester");
    const guest = gate("members");
    expect(guest).toContain('href="/portal"');
    expect(guest).not.toContain("k1566-body");
  });
  it("K1566-UN-009 /me がまだ答えない（読み中）間は「確かめています」だけで、中身も門の字も出さない（役が分かる前に管理者の中身を出さない）", () => {
    st.me = { isPending: true, data: undefined };
    const html = gate("members");
    expect(html).toContain("確かめています");
    expect(html).not.toContain("k1566-body");
    expect(html).not.toContain("この権限では見えない");
    expect(useMyRoles()).toEqual({ roles: undefined, isGuest: false });
  });
  it("K1566-UN-010 ログインしていない（session null）人は役が空で /me を呼ばない（問い合わせの enabled が false）。門は「この権限では見えない」", () => {
    st.session = null;
    st.me = { isPending: true, data: undefined };
    expect(useMyRoles()).toEqual({ roles: [], isGuest: false });
    expect(st.queried.every((q) => q.enabled === false)).toBe(true);
    expect(gate("members")).toContain("この権限では見えない");
  });
  it("K1566-UN-011 /me が 401・500 で落ちた（読み終わり・答えなし）ときは今のまま owner と同じ R1・R2 で、members の中身を描く（決める人に聞く所・この葉では替えない）", () => {
    for (const status of [401, 500]) {
      st.me = { isPending: false, isError: true, data: undefined };
      expect(useMyRoles(), String(status)).toEqual({ roles: ["R1", "R2"], isGuest: false });
      expect(gate("members"), String(status)).toContain("k1566-body");
    }
  });
});

describe("左のメニューの役（ticket-shell.tsx は役の表を写さず role.tsx の 1 つの関数を使う）", () => {
  it("K1566-UN-012 navRoleOfRoleId：owner・admin は R1、member・manager・staff は R3、viewer は R4、ops は R6、requester・null・undefined・空の字・unknown-role・constructor・__proto__ は役なし（undefined）。ticket-shell.tsx に写しの表 ROLE_OF が無く、role.tsx の navRoleOfRoleId を使う", () => {
    const want: [string | null | undefined, string | undefined][] = [
      ["owner", "R1"],
      ["admin", "R1"],
      ["member", "R3"],
      ["manager", "R3"],
      ["staff", "R3"],
      ["viewer", "R4"],
      ["ops", "R6"],
      ["requester", undefined],
      [null, undefined],
      [undefined, undefined],
      ["", undefined],
      ["unknown-role", undefined],
      ["constructor", undefined],
      ["__proto__", undefined],
    ];
    for (const [id, role] of want) expect(navRoleOfRoleId(id), JSON.stringify(id)).toBe(role);
    const shell = readFileSync(join(WEB, "features/F4/create-ticket/ticket-shell.tsx"), "utf8");
    expect(shell).not.toMatch(/\bROLE_OF\b/);
    expect(shell).toMatch(/import \{[^}]*\bnavRoleOfRoleId\b[^}]*\} from "@\/lib\/auth\/role"/);
    expect(shell).toMatch(/navRoleOfRoleId\(roleId\)/);
  });
});

describe("役割を変えた人（K-1573 の後の /me の答えを受けた画面の側・D-192.8）", () => {
  it("K1566-UN-013 メンバーで招いて役割を変える口で管理者にした人（K-1573 の後の /me の role_id が admin）は members・credentials の中身を描き、チケットの設定・メンバーの 1 人・AI のつなぎ・節目を作るの値に当たり、左のメニューの役は R1。管理者で招いて後からメンバー・マネージャーにした人（role_id member・manager）は「この権限では見えない」で、左のメニューの役は R3", () => {
    meIs("admin");
    expect(useMyRoles()).toEqual({ roles: ["R1", "R2"], isGuest: false });
    for (const sc of ["members", "credentials"] as const) {
      const html = gate(sc);
      expect(html, sc).toContain("k1566-body");
      expect(html, sc).not.toContain("この権限では見えない");
    }
    for (const [file, name] of [
      ["features/F9/settings/settings-page.tsx", "ADMIN_ROLES"],
      ["features/F10/invite/members-page.tsx", "CAN_SEE"],
      ["features/F10/member/member-page.tsx", "ADMIN_ROLES"],
      ["features/F10/ai/ws-ai-screen.tsx", "ADMIN_ROLE"],
      ["features/F4/create-ticket/create-masters.ts", "ADMIN_ROLES"],
    ] as const)
      expect(sees("admin", rolesIn(file, name)), file).toBe(true);
    expect(navRoleOfRoleId("admin")).toBe("R1");
    for (const id of ["member", "manager"]) {
      meIs(id);
      expect(gate("members"), id).toContain("この権限では見えない");
      expect(gate("members"), id).not.toContain("k1566-body");
      expect(navRoleOfRoleId(id), id).toBe("R3");
    }
  });
});
