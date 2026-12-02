// K-1377「【v1.0.3・バグ】チケットの詳細の画面が、承認の後の実行を一度も動いている形で読まないうちに PC が終えると、チケットを読み直さず
//   帯の完了の案内も［完了にする］も出ない」の画面の試験（実 Chrome・実装より先に積む・段 v1.0.3 の切る段）。行 ID は 11_tickets/K-1377.md の行の表。
//   由来：段 v1.0.2 の全部の CI 46285224921 の K770-M1-07（K-1376 は試験の順を固めて隠した）。本線 a95d0c6f2c の ticket-detail.tsx の見張りは
//   「同じ実行が動いている → 終わった」を見たときだけ読み直す。
//   作り：口は網の手前で差し替える（土台は tests/features/F5/approve-complete.harness.ts の mockApi）。承認の後の実行の一覧と今の実行の口
//   （listTicketRuns・getActionRun）の答えを止めておき、その間にチケットの口を「PC が終えた」形に替えてから答えを出す。
//   画面は実行を動いている形で一度も読まず、終わった形で初めて見る（PC が承認の直後に終えた回と同じ順を、時間で待たずに決まって作る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Request } from "@playwright/test";
import {
  MSG,
  TICKET,
  bandOf,
  executedBand,
  mockApi,
  openTicketSettled,
  ticketOf,
} from "../features/F5/approve-complete.harness.js";
import { approveVia } from "./approve-modal";
import { fidelityConfigTest } from "./kit";

const TICKET_PATH = `/api/v1/tickets/${TICKET}`;
/** 実行の一覧と今の実行の口（承認の後の実行を読む 2 つ） */
const isRunPath = (p: string): boolean => p === `${TICKET_PATH}/runs` || /^\/api\/v1\/action_runs\/[^/]+$/.test(p);
const isTicketRead = (req: Request): boolean => req.method() === "GET" && new URL(req.url()).pathname === TICKET_PATH;

test("K1377-UI-001 承認の後の実行を画面が動いている形で一度も読まないうちに PC が終えても、チケットを読み直して帯の完了の案内と［完了にする］を出す", async ({
  page,
}) => {
  const m = await mockApi(page); // 承認待ちの帯（承認して送る）・まだ実行は無い
  // 承認の後の実行を読む口の答えを止める門（mockApi より後に置いた route が先に受け、門が開いたら土台の答えへ渡す）
  let gate: Promise<void> | null = null;
  let open = (): void => {};
  const held: string[] = [];
  await page.route(
    (u) => isRunPath(u.pathname),
    async (route, req) => {
      if (gate) {
        held.push(new URL(req.url()).pathname);
        await gate;
      }
      await route.fallback();
    },
  );
  let ticketReads = 0;
  page.on("request", (req) => {
    if (isTicketRead(req)) ticketReads += 1;
  });
  await openTicketSettled(page);
  // 承認の後に画面が読み直すチケットは、まだ PC が受け取る前（実行待ち）の形
  m.on.ticket = () => ({
    status: 200,
    body: { data: ticketOf({ stage: "running", run: { phase: "execute", status: "queued", pc: "live" } }) },
  });
  gate = new Promise<void>((r) => (open = r));
  const reread = page.waitForResponse((r) => isTicketRead(r.request()));
  await approveVia(page, bandOf(page).getByRole("button", { name: "承認して送る" })); // 確かめの小窓を通す（K-229・D-143.4）
  await expect.poll(() => m.approves.length, "承認の口を 1 回呼んだ").toBe(1);
  await reread; // 承認の後のチケットの読み直しが届いた（実行待ちの形）
  await expect.poll(() => held.length, "画面は承認の後の実行を読みに行った（答えはまだ止めている）").toBeGreaterThan(0);
  // PC が実行を受け取って終えた：チケットの口も、実行の口（土台はチケットの答えに結んだ実行を返す）も、終わった形になる
  m.on.ticket = () => ({ status: 200, body: { data: ticketOf(executedBand) } });
  const before = ticketReads;
  gate = null;
  open();
  // 読み直したチケットで、帯は完了の案内に、題の行に［完了にする］が出る（K-1376 の K770-M1-07 と同じ字）
  await expect(
    bandOf(page).getByText(MSG.completeHint),
    "終わった実行を初めて見たらチケットを読み直し、帯に完了の案内を出す",
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: "完了にする", exact: true })).toBeVisible();
  await expect.poll(() => ticketReads, "終わった実行を見た後にチケットを読み直した").toBeGreaterThan(before);
});

/** 実行の一覧と今の実行の口が返す 1 件（ActionRunView・土台の runView と同じ欄） */
const runOf = (id: string, phase: "make" | "execute") => ({
  id,
  ticket_id: TICKET,
  phase,
  status: "done",
  by: { display_name: "山田" },
  pc: "live",
  silent: false,
  progress: null,
  stopped_reason: null,
  started_at: new Date().toISOString(),
  finished_at: new Date().toISOString(),
  checks: { state: "none" },
});
const MAKE_RUN = "0193c5a0-0000-7000-8000-0000000e1377";
const EXEC_RUN = "0193c5a0-0000-7000-8000-0000000e1378";

test("K1377-UI-002 承認の前から作る段の実行（終わった形）が一覧の先頭にあり、承認の後の別の実行も終わった形で初めて見えた（状態の字は done のまま id だけが替わる）とき、チケットを読み直して帯の完了の案内と［完了にする］を出す", async ({
  page,
}) => {
  const m = await mockApi(page);
  // 実行の口は門の route がまとめて返す：承認の前は作る段の実行 1 件、門が開いた後は承認の後の実行が先頭
  let gate: Promise<void> | null = null;
  let open = (): void => {};
  let after = false;
  const held: string[] = [];
  await page.route(
    (u) => isRunPath(u.pathname),
    async (route, req) => {
      const p = new URL(req.url()).pathname;
      if (gate) {
        held.push(p);
        await gate;
      }
      const list = after ? [runOf(EXEC_RUN, "execute"), runOf(MAKE_RUN, "make")] : [runOf(MAKE_RUN, "make")];
      const one = list.find((r) => p.endsWith(`/${r.id}`));
      const body = p.endsWith("/runs")
        ? { data: list, meta: { limit: 50 } }
        : one
          ? { data: one }
          : { error: "not_found", code: "NOT_FOUND" };
      await route.fulfill({ status: one || p.endsWith("/runs") ? 200 : 404, json: body });
    },
  );
  let ticketReads = 0;
  page.on("request", (req) => {
    if (isTicketRead(req)) ticketReads += 1;
  });
  await openTicketSettled(page);
  await expect(bandOf(page).getByRole("button", { name: "承認して送る" })).toBeVisible(); // 作る段の実行が終わった形で、承認待ち
  m.on.ticket = () => ({
    status: 200,
    body: { data: ticketOf({ stage: "running", run: { phase: "execute", status: "queued", pc: "live" } }) },
  });
  gate = new Promise<void>((r) => (open = r));
  const reread = page.waitForResponse((r) => isTicketRead(r.request()));
  await approveVia(page, bandOf(page).getByRole("button", { name: "承認して送る" })); // 確かめの小窓を通す（K-229・D-143.4）
  await expect.poll(() => m.approves.length, "承認の口を 1 回呼んだ").toBe(1);
  await reread;
  await expect.poll(() => held.length, "画面は承認の後の実行を読みに行った（答えはまだ止めている）").toBeGreaterThan(0);
  m.on.ticket = () => ({ status: 200, body: { data: ticketOf(executedBand) } });
  after = true; // PC が承認の後の実行を受け取って終えた（一覧の先頭が別の id の終わった実行に替わる）
  const before = ticketReads;
  gate = null;
  open();
  await expect(
    bandOf(page).getByText(MSG.completeHint),
    "id だけが替わった終わった実行を見たらチケットを読み直し、帯に完了の案内を出す",
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: "完了にする", exact: true })).toBeVisible();
  await expect.poll(() => ticketReads, "終わった実行を見た後にチケットを読み直した").toBeGreaterThan(before);
});

// 帯の完了の案内（実行が終わった後）の正のキャンバスの組。持ち主を K-228 から K-1377 に移した（PM の決め・類 G）
fidelityConfigTest(
  "K1377-UI-003 突き合わせの設定：band-confirm-done が enrolled・持ち主 K-1377・画面を整える道具に鍵・画面の側のセレクタに .k-panel が無い",
  ["band-confirm-done"],
  "K-1377",
);
