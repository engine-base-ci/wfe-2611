// K-1434「v1.0.4 の部品：色の札と人の丸（components/k の tone.ts・chip.tsx・chip.css）と、下絵の置き場 /dev/mock/v104-controls（42 状態）を
//   本線に入れ、札と丸の値（角丸・余白・丸の大きさ）を正本のトークンに足す。メンバーの行の人の丸を人の色に」の試験
//   （実 Chrome と、ファイルを読む試験・実装より先に積む）。的：開発用の置き場 /dev/mock/v104-controls。部品は口を呼ばない。
//   色の段の決め（何に・どの段）は tone.ts の 1 か所だけ（D-128.189・D-128.190）。画面に出す字と並びは下絵が正（写し .ticket-flow/out/v1.0.4/controls/shots/）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { KIND_TONE, STAGE_TONE, initialOf, kindTone, personTone, roleTone, stageTone } from "../../components/k/tone";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = join(WEB, "../..");
const MOCK = join(WEB, "app/(dev)/dev/mock/v104-controls");
const BASE = "/dev/mock/v104-controls";
const PERSON_TONES = ["teal", "indigo", "lavender", "amber", "coral", "sage"] as const;

/** 状態と持ち主の葉（v1.0.4 の切る段の決め・K-1434 の「状態と持ち主」） */
const OWNER: Readonly<Record<string, string>> = {
  create: "K-1442",
  "create-group-open": "K-1442",
  "create-kind-open": "K-1442",
  "create-stage-open": "K-1442",
  "create-assignee-open": "K-1442",
  "create-milestone-open": "K-1442",
  "create-milestone-empty": "K-1442",
  "create-errors": "K-1442",
  "create-typing": "K-1440",
  "create-start-open": "K-1443",
  "create-due-open": "K-1443",
  "create-due-range-open": "K-1436",
  "create-notify": "K-1437",
  "create-priority-open": "K-1427",
  "create-drafts-open": "K-1472",
  "create-leave-confirm": "K-1471",
  "members-roles": "K-1428",
  "members-role-open": "K-1428",
  priorities: "K-1426",
  "priorities-edit": "K-1426",
  "priorities-delete": "K-1426",
  "list-filter": "K-1446",
  "list-filter-mine": "K-1446",
  "list-filter-assignee-open": "K-1446",
  "list-filter-kind-open": "K-1446",
  "list-filter-typing": "K-1400",
  "calendar-filter": "K-1447",
  "gantt-filter": "K-1448",
  "people-colors": "K-1438",
  "tone-tags": "K-1439",
  "kselect-parts": "K-1435",
  "select-legacy": "K-1441",
  "saved-picks": "K-1444",
  "raw-picks": "K-1445",
  "people-handover": "K-1486",
  "people-account": "K-1487",
  // 節目（CS-H・PM の決め：登録の行は K-1442 が運ぶ・持ち主は各状態を mock: に持つ葉）
  milestones: "K-1493",
  "milestones-edit": "K-1493",
  "milestones-delete": "K-1493",
  "list-filter-milestone-open": "K-1495",
  "gantt-milestones": "K-1496",
  "overview-milestones": "K-1497",
};
const screenOf = (id: string): string =>
  id.startsWith("members") || id === "raw-picks"
    ? "members"
    : id.startsWith("priorities") || id.startsWith("milestones")
      ? "masters"
      : id === "people-account"
        ? "account"
        : "tickets";

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** 口を呼ばない：網の手前で口を 599・本人の Bridge（127.0.0.1:38617）は 404。呼ばれた口を数えて返す */
async function guard(page: Page): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 599, body: "" });
  });
  return calls;
}

async function openState(page: Page, id: string, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** 要素の上で CSS の変数の値（解いた色）を、同じ要素に当てた色として読む */
const resolved = (page: Page, sel: string, v: string): Promise<string> =>
  page
    .locator(sel)
    .first()
    .evaluate((el, name) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      el.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }, v);

// ---- ファイルの突き合わせ（ブラウザ不要） ----

const mockRows = () => {
  const src = readFileSync(join(MOCK, "mocks.tsx"), "utf8");
  const arr = /export const MOCKS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src)?.[1] ?? "";
  return [
    ...arr.matchAll(
      /\{\s*id:\s*"([^"]+)",\s*screen:\s*"([^"]+)",\s*label:\s*"([^"]*)",\s*ticket:\s*"([^"]*)",\s*leaf:\s*"([^"]*)",?\s*\}/g,
    ),
  ].map((m) => ({ id: m[1]!, screen: m[2]!, ticket: m[4]!, leaf: m[5]! }));
};

test("K1434-MK-001 状態の並びは 42 件で（v1.0.4 の節目の 6 状態を足した・K-1442 が運ぶ）、持ち主は切る段の表のとおり（ticket と leaf は同じ K-番号・重なり 0）", () => {
  const rows = mockRows();
  const ids = rows.map((r) => r.id);
  expect(new Set(ids).size, "同じ id が 2 つある").toBe(ids.length);
  expect([...ids].sort()).toEqual(Object.keys(OWNER).sort());
  for (const r of rows) {
    expect(r.ticket, `${r.id} の持ち主`).toBe(OWNER[r.id]);
    expect(r.leaf, `${r.id} の leaf は ticket と同じ`).toBe(r.ticket);
  }
});

test("K1434-MK-003 状態の画面は切る段の割り当てのとおり（tickets／members／masters／account）で、どれも screens.json に在る", () => {
  const rows = mockRows();
  expect(rows.length, "状態を読めない").toBeGreaterThan(0);
  for (const r of rows) expect(r.screen, `${r.id} の画面`).toBe(screenOf(r.id));
  const screens = JSON.parse(readFileSync(join(ROOT, "07_functional/screens.json"), "utf8")) as {
    items: { id: string }[];
  };
  const known = new Set(screens.items.map((s) => s.id));
  for (const s of new Set(rows.map((r) => r.screen))) expect(known.has(s), `screens.json に ${s} が無い`).toBe(true);
});

test("K1434-MK-002 部品は口を呼ばず値はトークンだけ：tone.ts・chip.tsx は call(・fetch(・useQuery( を持たない。chip.css は #色・rgb(・color-mix(・calc( と生の px を持たず、正本の部品 chip・chip-dot・avatar・avatar-sm・person-tag・person-tag-x・person-tag-x-hover の変数を読む", () => {
  for (const f of ["components/k/tone.ts", "components/k/chip.tsx"])
    expect(strip(readFileSync(join(WEB, f), "utf8")), f).not.toMatch(/\bcall\(|\bfetch\(|useQuery\(/);
  const css = strip(readFileSync(join(WEB, "components/k/chip.css"), "utf8"));
  expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|color-mix\(|calc\(|\d+px/);
  for (const v of [
    "--k-c-chip-pad",
    "--k-c-chip-radius",
    "--k-c-chip-gap",
    "--k-c-chip-dot-width",
    "--k-c-avatar-width",
    "--k-c-avatar-sm-width",
    "--k-c-person-tag-pad",
    "--k-c-person-tag-x-width",
    "--k-c-person-tag-x-hover-opacity",
  ])
    expect(css, v).toContain(`var(${v})`);
});

test("K1434-TN-001 色の段の決め：状態 8 つ・種別 4 つ・役割 4 つの段は下絵の組。状態は鍵（todo・doing・hold・checking・awaiting_approval・running・done）の決めが名前より勝ち、知らない名前は中立。種別は名前の決めが色の値の決めより勝ち、マスタの色の値（#537e7b など大小を問わない）は段に、知らない値は中立", () => {
  expect(STAGE_TONE).toEqual({
    未着手: "neutral",
    作業中: "indigo",
    確認中: "tertiary",
    承認待ち: "warning",
    実行中: "progress",
    渡し中: "amber",
    完了: "success",
    保留: "hold",
  });
  expect(KIND_TONE).toEqual({ タスク: "teal", QA: "danger", 課題: "warning", 会議: "tertiary" });
  expect(stageTone("ないもの")).toBe("neutral");
  expect(stageTone("進めている", "doing")).toBe("indigo");
  expect(stageTone("完了", "ないもの")).toBe("success");
  expect(stageTone("ないもの", null)).toBe("neutral");
  expect(kindTone("QA", "#6B5B99")).toBe("danger");
  expect(kindTone("自作の種別", "#537e7b")).toBe("teal-light");
  expect(kindTone("自作の種別", "#000000")).toBe("neutral");
  expect(kindTone("自作の種別")).toBe("neutral");
  expect([
    roleTone("管理者"),
    roleTone("マネージャー"),
    roleTone("メンバー"),
    roleTone("閲覧のみ"),
    roleTone("?"),
  ]).toEqual(["indigo", "teal", "lavender", "neutral", "neutral"]);
});

test("K1434-TN-002 人の色：同じ id はいつも同じ段・段は 6 色（teal・indigo・lavender・amber・coral・sage）のどれか・見本の 7 人で 4 色以上に分かれる。頭文字は表示名の最初の 1 字（前後の空白を除く・空なら空）", () => {
  const ids = ["taka", "sato", "suzuki", "yamada-h", "tanaka", "ito2", "watanabe"];
  for (const id of ids) {
    expect(personTone(id)).toBe(personTone(id));
    expect(PERSON_TONES as readonly string[]).toContain(personTone(id));
  }
  expect(new Set(ids.map(personTone)).size).toBeGreaterThanOrEqual(4);
  expect(personTone("")).toBe("teal");
  expect([initialOf(" 高本 聖斗"), initialOf("佐藤"), initialOf("  ")]).toEqual(["高", "佐", ""]);
});

// ---- 描ける・はみ出さない ----

test("K1434-UI-001 42 状態を幅 375・1440 で開く：どれも 200 で描け、横溢れ 0、口は 0 回。索引 /dev/mock/v104-controls は 42 の状態へのリンクを出す", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const calls = await guard(page);
  const bad: string[] = [];
  for (const id of Object.keys(OWNER))
    for (const w of [375, 1440]) {
      await openState(page, id, w);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (o > 0) bad.push(`${id} 幅 ${w}：${o}px`);
    }
  expect(bad, bad.join("\n")).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(BASE))?.status()).toBe(200);
  const hrefs = await page.locator(`a[href^="${BASE}/"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect([...hrefs].sort()).toEqual(
    Object.keys(OWNER)
      .map((id) => `${BASE}/${id}`)
      .sort(),
  );
  expect(calls).toEqual([]);
});

// ---- 札と丸の形 ----

test("K1434-UI-002 色の札（members-roles の自分の行の役割「管理者」）：data-f7-tone は indigo、地は淡い面（--k-f7-tone-soft）・字は淡い面の上の字（--k-f7-tone-ink）、角丸は高さの半分以上、左の余白 8・右の余白 10・字 12px・太さ 500、左の丸は 6×6 の濃い色（--k-f7-tone）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "members-roles");
  const chip = page.locator(".k-f10m-role-fixed .k-chip").first();
  await expect(chip).toHaveAttribute("data-f7-tone", "indigo");
  await expect(chip).toContainText("管理者");
  const got = await chip.evaluate((el) => {
    const s = getComputedStyle(el);
    const dot = el.querySelector(".k-chip-dot") as HTMLElement;
    const d = getComputedStyle(dot);
    return {
      bg: s.backgroundColor,
      fg: s.color,
      radius: parseFloat(s.borderTopLeftRadius),
      h: el.getBoundingClientRect().height,
      pl: s.paddingLeft,
      pr: s.paddingRight,
      size: s.fontSize,
      weight: s.fontWeight,
      dotW: dot.getBoundingClientRect().width,
      dotH: dot.getBoundingClientRect().height,
      dotBg: d.backgroundColor,
    };
  });
  expect(got.bg).toBe(await resolved(page, ".k-f10m-role-fixed .k-chip", "--k-f7-tone-soft"));
  expect(got.fg).toBe(await resolved(page, ".k-f10m-role-fixed .k-chip", "--k-f7-tone-ink"));
  expect(got.radius).toBeGreaterThanOrEqual(got.h / 2);
  expect([got.pl, got.pr, got.size, got.weight]).toEqual(["8px", "10px", "12px", "500"]);
  expect([got.dotW, got.dotH]).toEqual([6, 6]);
  expect(got.dotBg).toBe(await resolved(page, ".k-f10m-role-fixed .k-chip", "--k-f7-tone"));
});

test("K1434-UI-003 メンバーの行の人の丸（members-roles）：招待中でない行の丸はどれも data-f7-tone が 6 色のどれかで、塗りは --k-f7-tone・字は on-primary（白）。同じ人（同じメール）の行は同じ色で、佐藤・鈴木・田中は personTone(sato・suzuki・tanaka)。招待中の行の丸は「？」で人の色を持たない", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "members-roles");
  const rows = await page.locator(".k-f10m-row").evaluateAll((lis) =>
    lis.map((li) => {
      const a = li.querySelector(".k-inv-avatar") as HTMLElement;
      const probe = document.createElement("span");
      probe.style.color = "var(--k-f7-tone)";
      a.appendChild(probe);
      const tone = getComputedStyle(probe).color;
      probe.remove();
      return {
        invited: li.hasAttribute("data-invited"),
        name: (li.querySelector(".k-inv-sub")?.textContent ?? "").split("@")[0]!.trim(),
        dataTone: a.getAttribute("data-f7-tone"),
        bg: getComputedStyle(a).backgroundColor,
        text: a.textContent,
        tone,
      };
    }),
  );
  const people = rows.filter((r) => !r.invited);
  const invited = rows.filter((r) => r.invited);
  expect(people.length).toBeGreaterThanOrEqual(4);
  expect(invited.length).toBeGreaterThanOrEqual(1);
  const white = await resolved(page, ".k-f10m-row", "--k-on-primary");
  for (const r of people) {
    expect(PERSON_TONES as readonly (string | null)[], r.name).toContain(r.dataTone);
    expect(r.bg, r.name).toBe(r.tone);
  }
  const colorOf = await page
    .locator(".k-f10m-row:not([data-invited]) .k-inv-avatar")
    .first()
    .evaluate((a) => getComputedStyle(a).color);
  expect(colorOf).toBe(white);
  const byName = new Map<string, Set<string | null>>();
  for (const r of people) byName.set(r.name, (byName.get(r.name) ?? new Set()).add(r.dataTone));
  for (const [n, tones] of byName) expect(tones.size, `${n} の色は 1 つ`).toBe(1);
  // 見本の人の id とメールの頭が同じ人（佐藤・鈴木・田中）は、色が personTone(id) と同じ
  for (const id of ["sato", "suzuki", "tanaka"]) {
    expect(byName.has(id), `${id} の行が無い`).toBe(true);
    expect([...byName.get(id)!]).toEqual([personTone(id)]);
  }
  for (const r of invited) {
    expect(r.dataTone).toBeNull();
    expect(r.text).toBe("？");
  }
});

test("K1434-UI-004 人の札（create-notify の選んだ 3 人：佐藤 美咲・山田 花子・伊藤 亮）：札の data-f7-tone は personTone(sato・yamada-h・ito2)、地は淡い面、中の丸は 18×18 で頭文字、× は「<名前> を外す」で押す的 24×24（全体の押す的の最小と同じ）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "create-notify");
  const want = [
    { id: "sato", name: "佐藤 美咲" },
    { id: "yamada-h", name: "山田 花子" },
    { id: "ito2", name: "伊藤 亮" },
  ];
  const tags = page.locator(".k-person-tag");
  await expect(tags).toHaveCount(3);
  for (const [i, p] of want.entries()) {
    const tag = tags.nth(i);
    await expect(tag).toHaveAttribute("data-f7-tone", personTone(p.id));
    await expect(tag).toContainText(p.name);
    const av = tag.locator(".k-person-avatar");
    await expect(av).toHaveText(p.name.slice(0, 1));
    expect(await av.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])).toEqual([
      18, 18,
    ]);
    const x = tag.getByRole("button", { name: `${p.name} を外す` });
    expect(await x.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])).toEqual([
      24, 24,
    ]);
    const bg = await tag.evaluate((e) => getComputedStyle(e).backgroundColor);
    const soft = await tag.evaluate((e) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--k-f7-tone-soft)";
      e.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    });
    expect(bg).toBe(soft);
  }
});

test("K1434-UI-005 人の札の × のホバー：触れる前は敷きが透明（不透明度 0）、ホバーで 0 より大きく 1 未満（人の色を薄く敷く）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "create-notify");
  const x = page.locator(".k-person-tag-x").first();
  const before = await x.evaluate((e) => Number(getComputedStyle(e, "::before").opacity));
  expect(before).toBe(0);
  await x.hover();
  await expect.poll(() => x.evaluate((e) => Number(getComputedStyle(e, "::before").opacity))).toBeGreaterThan(0);
  const after = await x.evaluate((e) => Number(getComputedStyle(e, "::before").opacity));
  expect(after).toBeLessThan(1);
});

test("K1434-UI-006 暗い見た目：members-roles の役割の札の地（淡い面）は明るい見た目と違う色で、字との差が見える（地と字が同じ色でない）", async ({
  page,
  context,
  baseURL,
}) => {
  await guard(page);
  await openState(page, "members-roles");
  const read = () =>
    page
      .locator(".k-f10m-role-fixed .k-chip")
      .first()
      .evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  const [lightBg] = await read();
  await context.addCookies([{ name: "k-theme", value: "dark", url: String(baseURL) }]);
  await openState(page, "members-roles");
  const [darkBg, darkFg] = await read();
  expect(darkBg).not.toBe(lightBg);
  expect(darkBg).not.toBe(darkFg);
});

test("K1434-UI-007 選ぶ物の顔（create の閉じた形）：優先度「中」は amber の色のタグ（印の svg と字）、節目「12 月の締め」は indigo の色のタグ（旗）と期日「12/25」、担当者「高本 聖斗」は人の丸（personTone(taka)・18×18・頭文字「高」）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "create");
  const pri = page.locator('.k-color-tag[data-color="amber"]', { hasText: "中" }).first();
  await expect(pri).toBeVisible();
  await expect(pri.locator("svg.k-color-tag-icon")).toHaveCount(1);
  const ms = page.locator(".k-face", { hasText: "12 月の締め" }).first();
  await expect(ms).toBeVisible();
  await expect(ms.locator('.k-color-tag[data-color="indigo"] svg.k-color-tag-icon')).toHaveCount(1);
  await expect(ms.locator(".k-face-sub")).toHaveText("12/25");
  const me = page.locator(".k-face", { hasText: "高本 聖斗" }).locator(".k-person-avatar").first();
  await expect(me).toHaveAttribute("data-f7-tone", personTone("taka"));
  await expect(me).toHaveText("高");
  expect(await me.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])).toEqual([
    18, 18,
  ]);
});
