// K-370「預けたログイン情報の通しの画面の試験を、新しい画面と契約の口で書き直す」の試験（1/2：預けたらその場で 1 回ログインだけ試す・鍵は実行の間だけ）。
//   T-B-38（D-117.1・D-117.6）と T-B-05（D-102.2・D-017.1）を、新しい画面（/settings/credentials・K-356／K-372）→ 本物の API（createCredential・K-352／確かめの仕事・K-355）
//   → 本物の Bridge の輪（apps/bridge/dist・取り出しと結果の知らせは契約の口・K-354）→ 本物の Chrome → 的のログイン画面（/dev/fake-login）で通す。
//   的に向ける所（使える場所と仕事の開く先の直置き）は共通の道具 credential-e2e.ts の aimAtFake の注のとおり。
//   名前の頭は 11_tickets/K-370.md の行 ID、続けて正本の行 ID（op_gate.py が読む）。本人の Bridge は使わない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { admin } from "../_lib/api";
import { row } from "../k/credentials-mock";
// 作り物の秘密の値は apps/web/test/_fake/secrets.ts に置いて import する（.gitleaks.toml が置き場だけを外す・K-328）
import { K370_WRONG_PASSWORD } from "../../test/_fake/secrets";
import {
  PASSWORD,
  aimAtFake,
  deposit,
  fakeUrl,
  jobsOf,
  openFresh,
  runBridge,
  settled,
  stopBridges,
} from "./credential-e2e";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
// 1 本の試験で本物の Chrome のログインを 1〜2 回通す（1 回 10〜20 秒）
test.setTimeout(240_000);
test.afterEach(() => stopBridges());

function filesContain(dir: string, needle: string): string[] {
  const hits: string[] = [];
  const walk = (p: string): void => {
    let names: string[];
    try {
      names = readdirSync(p);
    } catch (e) {
      // 置き場がまだ無い（輪が一度も Chrome を開いていない）なら探す物が無い。ほかの誤りは試験を落とす
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    for (const f of names) {
      const q = join(p, f);
      const st = statSync(q, { throwIfNoEntry: false });
      if (!st) continue; // 見ている間に Chrome が消した一時ファイル
      if (st.isDirectory()) walk(q);
      else if (st.size < 50 * 1024 * 1024 && readFileSync(q).includes(needle)) hits.push(q);
    }
  };
  walk(dir);
  return hits;
}

test("K370-E2E-001 CHT-38-001 BRG-05-004 正しいログイン情報を新しい画面で預けると、行の札が「確かめている」→ Bridge が 1 回だけ入って「使える」。読み直しても同じ。仕事は 1 件で閉じ、証跡は 取り出し（credential.bridge_resolve）→ 確かめ（credential.login_check）の順に 1 つずつ", async ({
  page,
}) => {
  const u = await openFresh(page);
  const id = await deposit(page, { name: "K370_OK" });
  await expect(row(page, "K370_OK")).toContainText("確かめている");
  await aimAtFake(id, fakeUrl("ok"));
  await runBridge(u);
  expect(await settled(page, id, "K370_OK")).toBe("ok");
  await expect(row(page, "K370_OK")).toContainText("使える");
  await page.reload();
  await expect(row(page, "K370_OK")).toContainText("使える");
  const jobs = await jobsOf(u);
  expect(jobs.map(({ kind, state_id, result, browser }) => ({ kind, state_id, result, browser }))).toEqual([
    { kind: "login_check", state_id: "done", result: "ok", browser: "dedicated" },
  ]);
  const a = await admin<{ action: string }>(
    "select action from audit_events where tenant_id = $1 and action in ('credential.bridge_resolve', 'credential.login_check') order by created_at",
    [u.tenantId],
  );
  expect(a.map((x) => x.action)).toEqual(["credential.bridge_resolve", "credential.login_check"]);
});

test("K370-E2E-002 CHT-38-002 パスワードが違う → 行の札が「パスワードが違う」で「もう一度確かめる」が押せる。仕事は 1 件だけで done・bad_password（勝手に試し直さない）", async ({
  page,
}) => {
  const u = await openFresh(page);
  const id = await deposit(page, { name: "K370_BAD", password: K370_WRONG_PASSWORD });
  await aimAtFake(id, fakeUrl("ok"));
  await runBridge(u);
  expect(await settled(page, id, "K370_BAD")).toBe("bad_password");
  await expect(row(page, "K370_BAD")).toContainText("パスワードが違う");
  await expect(row(page, "K370_BAD").getByRole("button", { name: "もう一度確かめる", exact: true })).toBeEnabled();
  const jobs = await jobsOf(u);
  expect(jobs.map(({ state_id, result }) => ({ state_id, result }))).toEqual([
    { state_id: "done", result: "bad_password" },
  ]);
});

test("K370-E2E-003 CHT-38-002 2 段階を「なし」で預けたのに的が 2 段階を求める → 札は「止まった」（needs_2fa）。CAPTCHA の的 → 札は「画像の確認で止まった」（captcha）。どちらも仕事は 1 件ずつ", async ({
  page,
}) => {
  const u = await openFresh(page);
  const a = await deposit(page, { name: "K370_TWOSTEP" });
  await aimAtFake(a, fakeUrl("2fa"));
  const b = await deposit(page, { name: "K370_CAPTCHA" });
  await aimAtFake(b, fakeUrl("captcha"));
  await runBridge(u);
  expect(await settled(page, a, "K370_TWOSTEP")).toBe("needs_2fa");
  await expect(row(page, "K370_TWOSTEP")).toContainText("止まった");
  expect(await settled(page, b, "K370_CAPTCHA")).toBe("captcha");
  await expect(row(page, "K370_CAPTCHA")).toContainText("画像の確認で止まった");
  expect((await jobsOf(u)).length).toBe(2);
});

test("K370-E2E-004 CHT-38-003 BRG-05-004 鍵は実行の間だけ：入った後、画面・DB（仕事・預けたログイン情報・証跡・仕事の出来事）・Bridge の置き場（試験の輪の tmp/kaname-bridge）のどこにもパスワードの字が無い", async ({
  page,
}) => {
  const u = await openFresh(page);
  const id = await deposit(page, { name: "K370_SECRET" });
  await aimAtFake(id, fakeUrl("ok"));
  await runBridge(u);
  expect(await settled(page, id, "K370_SECRET")).toBe("ok");
  expect(await page.locator("body").innerText()).not.toContain(PASSWORD);
  const dump = JSON.stringify([
    await admin("select * from bridge_jobs where member_id = $1", [u.memberId]),
    await admin("select * from credentials where tenant_id = $1", [u.tenantId]),
    await admin("select * from audit_events where tenant_id = $1", [u.tenantId]),
    await admin("select * from bridge_job_events where member_id = $1", [u.memberId]),
  ]);
  expect(dump).not.toContain(PASSWORD);
  const hits = filesContain(join(tmpdir(), "kaname-bridge"), PASSWORD).map((x) => x.replace(tmpdir(), ""));
  expect(hits, `Bridge の置き場に値が残っている: ${hits.join(", ")}`).toEqual([]);
});

// ---- 書き直しの片付け（ファイルを読む） ----

const SCREENS = join(ROOT, "apps/web/tests/screens");
const SPECS = join(ROOT, "07_qa/test-specs");

test("K370-SRC-001 通しの試験（qa-b-login-check・qa-b-two-factor・共通の道具 credential-e2e）は止め（test.fixme・.skip）も固定の待ち（waitForTimeout）も前の道すじ（/api/auth-ext/vault・/api/auth-ext/bridge/credentials）も持たず、前の 2 本（qa-b-credential-vault・qa-b-infisical）は無い", () => {
  const files = ["qa-b-login-check.spec.ts", "qa-b-two-factor.spec.ts", "credential-e2e.ts"];
  const bad = files.flatMap((f) => {
    const src = readFileSync(join(SCREENS, f), "utf8");
    return ["test.fixme(", "test.skip(", "waitForTimeout(", "/api/auth-ext/vault", "/api/auth-ext/bridge/credentials"]
      .filter((w) => src.includes(w))
      .map((w) => `${f}：${w}`);
  });
  expect(bad, bad.join("\n")).toEqual([]);
  for (const gone of ["qa-b-credential-vault.spec.ts", "qa-b-infisical.spec.ts"])
    expect(statSync(join(SCREENS, gone), { throwIfNoEntry: false }), `${gone} が残っている`).toBeUndefined();
});

test("K370-DOC-001 正本の行：BRG-05-004〜006・BRG-14-001・002・005・008・CHT-38-001〜003・CHT-39-001〜004 のどれも「K-370」を置き換え先に持たない（K-356 が付けた止めを外した）。書き直した行は結果の欄が新しい試験のファイル、重なりで外した行は BLOCKED と置き換え先の行 ID を持つ", () => {
  const lines = [
    ...readFileSync(join(SPECS, "bridge.md"), "utf8").split("\n"),
    ...readFileSync(join(SPECS, "screens/clone-chat.md"), "utf8").split("\n"),
  ];
  const rowOf = (id: string) => lines.find((l) => l.startsWith(`| ${id} |`)) ?? "";
  const kept = ["CHT-38-001", "CHT-38-002", "CHT-38-003", "CHT-39-001", "CHT-39-002", "CHT-39-003", "BRG-05-004"];
  const moved: Record<string, RegExp> = {
    "BRG-05-005": /BLOCKED[^|]*K354-BRG-004/,
    "BRG-05-006": /BLOCKED[^|]*K354-API-012/,
    "BRG-14-001": /人が確かめる|BLOCKED[^|]*K370-HC-001/,
    "BRG-14-002": /人が確かめる|BLOCKED[^|]*K370-HC-001/,
    "BRG-14-005": /BLOCKED[^|]*K372-UI-014/,
    "BRG-14-008": /BLOCKED[^|]*K372-UI-014/,
    "CHT-39-004": /BLOCKED[^|]*K357-UI-012/,
  };
  const bad: string[] = [];
  for (const id of [...kept, ...Object.keys(moved)]) {
    const r = rowOf(id);
    if (!r) bad.push(`${id}：行が無い`);
    else if (r.includes("K-370")) bad.push(`${id}：まだ K-370 を置き換え先に持つ`);
  }
  for (const id of kept) {
    const r = rowOf(id);
    if (r && !/screens\/qa-b-(login-check|two-factor)\.spec\.ts/.test(r))
      bad.push(`${id}：結果の欄が新しい試験のファイルを指さない`);
  }
  for (const [id, re] of Object.entries(moved)) {
    const r = rowOf(id);
    if (r && !re.test(r)) bad.push(`${id}：置き換え先 ${re} が無い`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});
