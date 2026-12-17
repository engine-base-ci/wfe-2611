// PC をつなぐ（K-57）の契約の口の振る舞い。前の道すじ（/api/auth-ext/bridge/pair・claim・heartbeat・latest・download・file）の中身をここへ移した。
//   createPairingCode（本人）→ 画面に出す接続コード（10 分・1 回だけ・前のコードは使えなくなる）
//   claimPairingCode（PC。まだ印が無い・コードそのものが鍵・1 分 5 回）→ PC の印を 1 回だけ返す
//   sendHeartbeat（PC の印）→ 最後に見えた時刻・自己診断・版。古い Bridge には「古い」を足す（E-CONN-012）
//   listMyDevices（本人）→ 自分の PC（アカウント全体・D-128.137）。印もハッシュも返さない
//   getLatestBridgeRelease・downloadBridgeRelease（本人か PC の印）→ 配布物（D-015・D-109）。?version= で版の比べ・Mac は CPU で選ぶ（K-1510・D-191.2・D-191.4）
//     配布物の頭が公開の置き場（GitHub の Releases・publicReleaseBase の形・D-192.10）なら、会社の置き場の鍵で署名せず、
//     目録は署名なしで読み、ファイルは {頭}/{名前} を 1 回引いた 302 の先（GitHub の期限つきの URL）を渡す（K-1572）
//   askDeviceProbe（本人）・reportProbeResult（PC の印）→ 1 往復の確かめ（K-1510・D-191.1）。知らせの答えの probe でも確かめを渡す
// DB に書くのは関門 C2 の関数（app.bridge_code_new・app.bridge_code_claim・app.bridge_beat・app.bridge_beat_probe・app.bridge_probe_ask・app.bridge_probe_result）だけ。ログに接続コード・PC の印・challenge を出さない
import type pg from "pg";
import { publicReleaseBase } from "@kaname/config";
import { KanameError } from "@kaname/errors";
import type { ObjectStore } from "@kaname/storage";
import type { TenantContext } from "@kaname/db/context";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import {
  isListed,
  legacyDirOf,
  legacyInstaller,
  pickInstaller,
  pickUpdate,
  releaseFileResponse,
  releaseState,
  resolvePublicAsset,
} from "../../../auth/bridge-release.js";
import { cleanLabel, newCode, newDeviceToken, normalizeCode, normalizeMachineId, sha256 } from "./code.js";
import { rawBody } from "../../F5/delegate/bridge.js";
import { compareBridgeVersion, newChallenge, parseProbeResult, probeCode } from "./probe.js";

/** この版より古い Bridge には仕事を渡さない（apps/bridge/src/loop.ts の BRIDGE_PROTOCOL と揃える） */
export const BRIDGE_PROTOCOL_MIN = 5;
/** 古い Bridge のとき、自己診断に足す 1 行（画面は fix=update を見て入れ直しを案内する・E-CONN-012） */
export const OUTDATED_CHECK = {
  name: "Bridge が新しい",
  ok: false,
  detail: "この PC の Bridge が古いので、自分のAI に仕事を渡せません。Bridge を入れ直してください",
  fix: "update",
  code: "E-CONN-012",
};
/** 自己診断の行は 50 まで（大きすぎる知らせで行を膨らませない） */
const HEALTH_MAX = 50;
/** 自己診断の 1 行の文字の上限（名前・説明・直し方・エラーの ID） */
const CHECK_TEXT_MAX = { name: 80, detail: 500, fix: 40, code: 20 } as const;
/** 自己診断の 1 行は name・ok・detail・fix・code だけを、文字（ok は真偽）にして長さで切って残す。ほかの欄・入れ子・名前の無い行は捨てる */
function cleanCheck(x: unknown): { name: string; ok: boolean; detail?: string; fix?: string; code?: string } | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? [...v].slice(0, max).join("") : undefined);
  const name = text(o["name"], CHECK_TEXT_MAX.name);
  if (!name || typeof o["ok"] !== "boolean") return null;
  const out: { name: string; ok: boolean; detail?: string; fix?: string; code?: string } = { name, ok: o["ok"] };
  for (const k of ["detail", "fix", "code"] as const) {
    const v = text(o[k], CHECK_TEXT_MAX[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export interface ConnectPcDeps {
  appPool: pg.Pool;
  /** 配布物の置き場（設定の BRIDGE_RELEASE_DIR・BRIDGE_RELEASE_BASE） */
  release: { dir: string; base: string };
  /** 外の置き場の署名 URL を出す関門 C4（packages/storage・D-128.153） */
  objects: Pick<ObjectStore, "signExternal">;
}

const invalid = (field: string, message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
const fromCatalog = (code: string, extra: Record<string, unknown> = {}): HookReply => {
  const e = new KanameError(code);
  return { status: e.status, body: { ...e.toJSON(), ...extra } };
};
const OS = new Set(["mac", "win"]);
const ARCH = new Set(["arm64", "x64"]);
const unauthenticated = (): HookReply => ({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
/** DB に書けない・読めない：503・E-PAGE-003。ログは口の名前と例外の名前だけ（PC の印・challenge・DB の文を出さない・D-130.2） */
const dbDown = (op: string, e: unknown): HookReply => {
  console.error(`[bridge] ${op}: DB に書けなかった（${(e as Error)?.name ?? "Error"}）`);
  return { status: 503, body: new KanameError("E-PAGE-003").toJSON() };
};
/** 知らせの protocol は整数だけ持つ（ほかは null） */
const protocolOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

export function connectPcHooks(d: ConnectPcDeps): Record<string, Hook> {
  /** 頭が公開の置き場（D-192.10）か。試験が設定を替えるので呼ぶたびに見る（覚えない） */
  const isPublic = (): boolean => publicReleaseBase(d.release.base) !== null;
  /** 外の置き場のファイルの期限つき URL（関門 C4 が置き場の仕組みで作る・D-128.153・D-128.160）。
   *  作れない（置き場の口が無い）は E-PAGE-007、渡せない名前は null（呼び手が 404 にする）。
   *  公開の置き場（D-192.10）は会社の鍵で署名せず、GitHub の 302 の先を渡す（その札に無い＝null・読めない＝E-PAGE-007・証跡は残さない） */
  const signed = async (ctx: TenantContext, name: string) => {
    if (isPublic()) {
      const p = await resolvePublicAsset(d.release.base, name);
      if (p.state === "ok") return { ok: true as const, url: p.url, expiresAt: p.expiresAt };
      return { ok: false as const, reply: p.state === "missing" ? null : fromCatalog("E-PAGE-007") };
    }
    const s = await d.objects.signExternal(ctx, d.release.base, name);
    if (s.status === "done") return { ok: true as const, url: s.value.url, expiresAt: s.value.expiresAt };
    return { ok: false as const, reply: s.status === "failed" ? fromCatalog("E-PAGE-007") : null };
  };
  /** 新しい版の中身の受け取り先：手元のフォルダなら Kaname の口、外の置き場なら期限つき URL */
  /** 目録を署名つきで読む口（K-133）：置き場の仕組みの署名（期限 60 秒・証跡は残さない D-138.2）。
   *  failed（その頭に署名を作れない＝開発・置き場の外の URL）は null で、今までどおり署名なしで読む。denied は例外（届かない側） */
  const manifestSigner =
    (ctx: HookArgs["ctx"]) =>
    async (name: string, ttl: number): Promise<string | null> => {
      const r = await d.objects.signExternal(ctx, d.release.base, name, ttl, { audit: false });
      if (r.status === "done") return r.value.url;
      if (r.status === "failed") return null;
      throw new Error(r.reason);
    };
  const fileUrl = async (ctx: TenantContext, from: "dir" | "base", name: string) => {
    if (from === "dir") return { ok: true as const, url: `/api/v1/bridge/releases/${encodeURIComponent(name)}/file` };
    return signed(ctx, name);
  };
  /** 配布物を渡す。手元のフォルダならファイルをそのまま流す。外の置き場なら短い期限の URL を 200 で返す（D-128.153。302 の転送はしない）。
   *  公開の置き場（D-192.10）も同じ形（url は GitHub の 302 の先・expires_at はその期限） */
  const give = async (ctx: TenantContext, from: "dir" | "base", name: string): Promise<HookReply | null> => {
    if (from === "base") {
      const s = await signed(ctx, name);
      if (!s.ok) return s.reply;
      return { status: 200, body: { data: { url: s.url, expires_at: s.expiresAt.toISOString() } } };
    }
    const r = releaseFileResponse(d.release.dir, name);
    return r ? { status: 200, body: null, raw: r } : null;
  };

  return {
    createPairingCode: {
      before: async (a: HookArgs) => {
        const code = newCode();
        let r: { rows: { exp: Date }[] };
        try {
          r = await d.appPool.query<{ exp: Date }>("select app.bridge_code_new($1, $2, $3) as exp", [
            a.ctx.tenantId,
            a.ctx.userId,
            sha256(code),
          ]);
        } catch (e) {
          // セッションの人がその会社のメンバーでない（DB の app.people_same_tenant が 22023）：コードを作らず 403（K-144 ㉔）。
          //   答えに DB の文を出さない（D-130.2）。ほかの失敗はそのまま上げる
          if ((e as { code?: string }).code !== "22023") throw e;
          console.error("[bridge] 接続コードを作れなかった（その会社のメンバーでない・22023）");
          return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
        }
        return { status: 201, body: { data: { code, expires_at: new Date(r.rows[0]!.exp).toISOString() } } };
      },
    },
    claimPairingCode: {
      noIdempotency: true, // 答えに PC の印が入る。器に残さない
      before: async (a: HookArgs) => {
        const c = normalizeCode(a.input["code"]);
        if (!c.ok) return invalid("code", c.message);
        const m = normalizeMachineId(a.input["machine_id"]);
        if (!m.ok) return invalid("machine_id", m.message);
        const label = cleanLabel(a.input["device_label"]);
        const token = newDeviceToken();
        // 同じ人の同じ PC の印（machine_id）の生きている行だけを切る。名前では見分けない・印が無ければ何も切らない（D-128.174）
        const r = await d.appPool.query<{ session_id: string; member_id: string }>(
          "select * from app.bridge_code_claim($1, $2, $3, $4::uuid)",
          [sha256(c.code), label, sha256(token), m.machineId],
        );
        const row = r.rows[0];
        // 違う・期限切れ・使い終わり・出し直した前のコードは、同じ返事（どれかを見分けさせない・D-089）。
        //   形どおりのコードが DB で使えないだけなので 422 でなく 404（番号は類 not_found から出る・欄・details は付けない・K-639）
        if (!row) return fromCatalog("E-CONN-013");
        return {
          status: 201,
          body: {
            data: { device_token: token, device_id: row.session_id, member_id: row.member_id, device_label: label },
          },
        };
      },
    },
    sendHeartbeat: {
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
        const outdated = !(Number(a.input["protocol"]) >= BRIDGE_PROTOCOL_MIN);
        // 自己診断の行は Bridge が書いたとおりに残す：入口（op.ts）は字を NFKC でそろえるので「（Claude in Chrome）」が「(Claude in Chrome)」になり、
        //   画面が行の名前で Chrome の行を見つけられず一手が出なかった（K1150-M1-03）。正規化の前の体を読む（K-742 の rawBody と同じ作り）
        const body = await rawBody(a);
        const raw = "health" in body ? body["health"] : a.input["health"];
        const health = Array.isArray(raw)
          ? raw
              .map(cleanCheck)
              .filter((x) => x !== null)
              .slice(0, HEALTH_MAX)
          : [];
        const withVersion = outdated ? [...health, OUTDATED_CHECK] : health;
        const version = typeof a.input["version"] === "string" ? a.input["version"].slice(0, 40) : null;
        let alive: boolean;
        let browser: string | null;
        let probe: unknown;
        try {
          // 1 往復の確かめ（K-1510）：知らせの前に、要れば確かめを作り、答えを待っている確かめを受け取る（challenge は毎回作り、使わなければ捨てる）
          const p = await d.appPool.query<{ p: unknown }>("select app.bridge_beat_probe($1, $2, $3) as p", [
            sid,
            protocolOf(a.input["protocol"]),
            newChallenge(),
          ]);
          probe = p.rows[0]?.p ?? null;
          const ok = await d.appPool.query<{ ok: boolean }>("select app.bridge_beat($1, $2::jsonb, $3) as ok", [
            sid,
            raw === undefined && !outdated ? null : JSON.stringify(withVersion),
            version,
          ]);
          alive = ok.rows[0]?.ok === true;
          const br = alive
            ? await d.appPool.query<{ b: string | null }>("select app.bridge_browser($1) as b", [sid])
            : null;
          browser = br?.rows[0]?.b ?? null;
        } catch (e) {
          // DB に書けない・読めない：503・E-PAGE-003（K-360）。Bridge は次の知らせ（60 秒ごと）で送り直す。
          //   書く所（app.bridge_beat）で落ちたら、何も変わらず前の報告のまま。読む所（app.bridge_browser）で落ちたら、
          //   知らせ（最後に見えた時刻・自己診断・報告の時刻）は残り、答えだけ 503 になる（送り直しても行は増えない）。
          //   答えに DB の文を出さない（D-130.2）。ログは口の名前と例外の名前だけ（PC の印・番号・DB の文を出さない）。
          //   状態は 503 を直に書く（目録の E-PAGE-003 の種類 dependency の数に頼らないので fromCatalog は使わない）
          console.error(`[bridge] sendHeartbeat: 生きている知らせを残せなかった（${(e as Error)?.name ?? "Error"}）`);
          return { status: 503, body: new KanameError("E-PAGE-003").toJSON() };
        }
        if (!alive) return { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
        // device_id はその PC の番号（sessions.id＝一覧 listMyDevices の id）。PC の印ではない（K-360・画面が「この行はこの PC か」を見分ける）
        return { status: 201, body: { data: { ok: true, browser, outdated, device_id: sid, probe } } };
      },
    },
    listMyDevices: {
      before: async (a: HookArgs) => {
        const r = await d.appPool.query<{ v: unknown[] }>("select app.bridge_devices($1) as v", [a.ctx.userId]);
        const data = r.rows[0]?.v ?? [];
        return { status: 200, body: { data, meta: { limit: data.length } } };
      },
    },
    getLatestBridgeRelease: {
      before: async (a: HookArgs) => {
        const s = await releaseState(
          isPublic() ? { ...d.release, publicStore: true } : { ...d.release, sign: manifestSigner(a.ctx) },
        );
        if (s.state === "unreachable") return fromCatalog("E-PAGE-007");
        // 入れた版との比べ（D-191.2）：?version= を付けた時だけ compare を足す（付けない時は前の形のまま）
        const installed = a.c.req.query("version");
        const asked = installed !== undefined;
        if (s.state === "none")
          return { status: 200, body: { data: asked ? { released: false, compare: "unknown" } : { released: false } } };
        const os = a.c.req.query("os") ?? "";
        const arch = a.c.req.query("arch") ?? "";
        const f = OS.has(os) && ARCH.has(arch) ? pickUpdate(s.m, os as "mac" | "win", arch as "arm64" | "x64") : null;
        const link = f ? await fileUrl(a.ctx, s.from, f.name) : null;
        if (link && !link.ok && link.reply) return link.reply;
        return {
          status: 200,
          body: {
            data: {
              released: true,
              version: s.m.version,
              released_at: s.m.released_at,
              update: f && link?.ok ? { name: f.name, url: link.url, sha256: f.sha256, size: f.size } : null,
              ...(asked ? { compare: compareBridgeVersion(installed, s.m.version) } : {}),
            },
          },
        };
      },
    },
    askDeviceProbe: {
      before: async (a: HookArgs) => {
        // 本人が押して確かめ直す（K-1510）。持ち主の確かめは DB の関数（app.account_members）でもう 1 度（D-128.166）
        let v: { result: string; probe_id?: string; asked_at?: string } | null;
        try {
          const r = await d.appPool.query<{ v: typeof v }>("select app.bridge_probe_ask($1, $2, $3) as v", [
            a.ctx.userId,
            a.id,
            newChallenge(),
          ]);
          v = r.rows[0]?.v ?? null;
        } catch (e) {
          return dbDown("askDeviceProbe", e);
        }
        if (!v) return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
        if (v.result === "asleep") return fromCatalog("E-CONN-018");
        if (v.result === "old") return fromCatalog("E-CONN-019");
        return {
          status: 200,
          body: {
            data: { probe_id: v.probe_id, state: "checking", asked_at: new Date(String(v.asked_at)).toISOString() },
          },
        };
      },
    },
    reportProbeResult: {
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return unauthenticated();
        // 理由の文は Bridge が書いたまま読む（入口の字のそろえの前）。形は入口が契約の strict な形で確かめ済み
        const body = await rawBody(a);
        const parsed = parseProbeResult(body);
        if (!parsed.ok) return invalid(parsed.field, parsed.message);
        const p = parsed.value;
        let state: string | null;
        try {
          // 答えが合うかは DB の関数が challenge と比べる。番号は「合わない」の時の物を先に決めて渡す（ready なら関数が捨てる）
          const r = await d.appPool.query<{ v: string | null }>(
            "select app.bridge_probe_result($1, $2, $3, $4, $5, $6) as v",
            [sid, a.id, p.ok, p.answer, probeCode(p.ok, false, p.code), p.ok ? null : p.detail],
          );
          state = r.rows[0]?.v ?? null;
        } catch (e) {
          return dbDown("reportProbeResult", e);
        }
        // その PC の今の確かめでない（無い・別の PC・もう答えた・切れた・替わった）：どれも同じ 404（欄・details を付けない）
        if (!state) return fromCatalog("E-CONN-020");
        return { status: 200, body: { data: { state } } };
      },
    },
    downloadBridgeRelease: {
      before: async (a: HookArgs) => {
        const name = a.c.req.param("name") ?? "";
        const s = await releaseState(
          isPublic() ? { ...d.release, publicStore: true } : { ...d.release, sign: manifestSigner(a.ctx) },
        );
        if (s.state === "unreachable") return fromCatalog("E-PAGE-007");
        if (OS.has(name)) {
          const os = name as "mac" | "win";
          // Mac の CPU（D-191.4）：arm64・x64 だけ。mac 以外の名前では見ない
          //   契約は ?arch= の空を許す（allowEmptyValue）ので、空は付けないのと同じ（ST202）
          const given = os === "mac" ? a.c.req.query("arch") : undefined;
          const rawArch = given === "" ? undefined : given;
          if (rawArch !== undefined && !ARCH.has(rawArch)) return invalid("arch", "arm64 か x64 を指定してください");
          const arch = rawArch as "arm64" | "x64" | undefined;
          // 人が受け取るインストーラ（目録にあれば目録のもの。Universal が先・無ければ CPU どおり・Intel に arm64 を渡さない）
          const inst = s.state === "ok" ? pickInstaller(s.m, os, arch) : null;
          const viaManifest = s.state === "ok" && inst ? await give(a.ctx, s.from, inst.name) : null;
          if (viaManifest) return viaManifest;
          // 前の探し方に落とすのは、手元のフォルダに目録のファイルが無い時だけ（目録が無い頃の置き方）。
          //   目録のファイルが在れば、読めても読めなくても落とさない（壊れた目録・win の universal・目録で選べない）
          const legacyDir = legacyDirOf(d.release.dir);
          const legacy = legacyInstaller(legacyDir, os, arch);
          const viaDir = legacy ? await give(a.ctx, "dir", legacy) : null;
          return viaDir ?? fromCatalog("E-CONN-014");
        }
        if (/^[a-z]+$/.test(name)) return invalid("name", "mac か win を指定してください");
        // 自分で入れ替える中身：目録に載った名前だけ（名前で置き場の外を指させない）
        const f = s.state === "ok" ? isListed(s.m, name) : null;
        const out = f && s.state === "ok" ? await give(a.ctx, s.from, f.name) : null;
        return out ?? { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
      },
    },
  };
}
