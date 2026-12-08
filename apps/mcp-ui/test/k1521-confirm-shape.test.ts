// K-1521「Claude の中のカード：作る・更新・渡すの確かめ」の単体の試験 1（入口・作る・断り・直に作った・控えの鍵）：
//   道具の答え（下書き・押した答え・断り）→ カードの形（状態・題・値・操作・理由・送った後の字）と、押す・読み直す呼び
//   （apps/mcp-ui/cards/confirm/confirm-shape.ts）。ブラウザ・口は使わない。材料は ./k1521-confirm.fixture.ts。
//   行 ID は 11_tickets/K-1521.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CONFIRM_TOOLS,
  memoryKey,
  pressCall,
  rereadCall,
  type ConfirmView,
  type ToolReply,
} from "../cards/confirm/confirm-shape";
import {
  T128,
  T121,
  NEW_ID,
  SATO,
  TOKEN,
  OPEN_CREATE,
  SUB_CREATE,
  ROLE_WHY,
  VIEWER_REASON,
  PLAN_WHY_CREATE,
  ok,
  bad,
  planText,
  createInput,
  createDraft,
  updateInput,
  updateDraft,
  REASON,
  handInput,
  handDraft,
  view,
  act,
  DRAFT_FACTS,
  OPEN,
  EMPTY,
} from "./k1521-confirm.fixture";

describe("K-1521 確かめのカード：入口と読み込み中", () => {
  it("K1521-CARD-001 確かめのカードを出す道具はちょうど 14 個（この並び）", () => {
    expect(CONFIRM_TOOLS).toEqual([
      "create_ticket",
      "update_ticket",
      "update_ticket_body",
      "complete_ticket",
      "delete_ticket",
      "restore_ticket_version",
      "restore_ticket_items",
      "create_ticket_handover",
      "answer_ticket_handover",
      "update_ticket_guest_shares",
      "accept_client_request",
      "decline_client_request",
      "reply_client_request",
      "invite_members",
    ]);
  });

  it("K1521-CARD-002 知らない道具（道具の名前も draft.tool も 14 個に無い）は「表示できません」と Kaname で開くだけ", () => {
    expect(view({ tool: "list_tickets", reply: ok({ data: [] }) })).toEqual({
      ...EMPTY,
      state: "unknown",
      title: "この下書きは表示できません",
      sub: "Kaname で開いて確かめてください",
      facts: [],
      acts: [{ ...OPEN, path: "/" }],
    });
    // 道具の名前が無い（器が教えない）ときは draft.tool で決める
    expect(view({ tool: null, reply: createDraft() }).title).toBe("チケットを作る");
  });

  it("K1521-CARD-003 道具の答えがまだ来ていない（reply null）は読み込み中：棒・2 つの操作は出したまま押せない（cf-loading）", () => {
    expect(view({ args: createInput() })).toEqual({
      ...EMPTY,
      state: "loading",
      title: "チケットを作る",
      sub: SUB_CREATE,
      facts: [],
      acts: [
        { ...OPEN, off: true, ...OPEN_CREATE },
        { key: "press", label: "作る", variant: "primary", off: true },
      ],
      skel: true,
    });
  });
});

describe("K-1521 作るの確かめ（create_ticket）", () => {
  it("K1521-CARD-004 下書き（cf-create）：題・説明・値 4 つ（名前は labels で）・「Kaname で開く」は作る画面に題名を入れて開く・「作る」", () => {
    expect(view({ args: createInput(), reply: createDraft() })).toEqual({
      ...EMPTY,
      state: "draft",
      title: "チケットを作る",
      sub: SUB_CREATE,
      facts: DRAFT_FACTS,
      acts: [
        { ...OPEN, ...OPEN_CREATE },
        { key: "press", label: "作る", variant: "primary", off: false },
      ],
    });
  });

  it("K1521-CARD-005 labels に名前が無い id は「—」で出す（id の字を出さない）", () => {
    const v = view({ reply: createDraft(createInput(), { labels: {} }) });
    expect(v.facts).toEqual([
      { label: "題名", value: T128.title },
      { label: "担当者", value: "—" },
      { label: "期限", value: "12/11（金）" },
      { label: "グループ", value: "—" },
    ]);
    expect(JSON.stringify(v)).not.toContain(SATO);
    expect(act(v, "press")?.off).toBe(false);
  });

  it("K1521-CARD-006 会話で直した後（cf-redrafted）：前の下書き（同じ道具・同じ相手）と違う値に「直しました」・同じ値には印なし", () => {
    const v = view({
      reply: createDraft(createInput({ due_on: "2026-12-10" })),
      memory: { last: { target: null, input: createInput() }, done: null },
    });
    expect(v.facts).toEqual([
      { label: "題名", value: T128.title },
      { label: "担当者", value: "佐藤" },
      { label: "期限", value: "12/10（木）", mark: { tone: "fixed", text: "直しました" } },
      { label: "グループ", value: "経理" },
    ]);
    expect(v.state).toBe("draft");
  });

  it("K1521-CARD-007 前の下書きが別の相手（別のチケット）・前の作るの下書きが別の題名なら印を付けない", () => {
    const v = view({
      tool: "update_ticket",
      reply: updateDraft(),
      memory: {
        last: { target: T121.id, input: { ...updateInput, ticket_id: T121.id, due_on: "2026-12-01" } },
        done: null,
      },
    });
    expect(v.facts.some((f) => f.mark)).toBe(false);
    // 作るは相手が無いので、前の下書きの題名が違えば別の下書き（別の会話・何日も前の作る）＝印を付けない
    const other = view({
      reply: createDraft(createInput({ due_on: "2026-12-10" })),
      memory: { last: { target: null, input: createInput({ title: "別の請求書を送る" }) }, done: null },
    });
    expect(other.facts.some((f) => f.mark)).toBe(false);
  });

  it("K1521-CARD-008 題名が空白だけ・期限が過ぎた日（cf-invalid）：欄に「空です」「過ぎた日です」・「作る」は押せない＋理由", () => {
    const v = view({ reply: createDraft(createInput({ title: "  ", due_on: "2026-12-01" })) });
    expect(v.facts).toEqual([
      { label: "題名", value: "", mark: { tone: "bad", text: "空です" } },
      { label: "担当者", value: "佐藤" },
      { label: "期限", value: "12/1（火）", mark: { tone: "bad", text: "過ぎた日です" } },
      { label: "グループ", value: "経理" },
    ]);
    expect(act(v, "press")).toEqual({ key: "press", label: "作る", variant: "primary", off: true });
    expect(v.why).toBe("まだ作れません。題名と期限を会話で Claude に伝えるか、Kaname で開いて直してください");
    expect(v.state).toBe("draft");
  });

  it("K1521-CARD-009 期限の境目は日本の日付：今日は過ぎていない・日本の 0 時を回ると前の日は過ぎた日", () => {
    expect(act(view({ reply: createDraft(createInput({ due_on: "2026-12-06" })) }), "press")?.off).toBe(false);
    // 2026-12-05 23:59 JST（14:59 UTC）の 12/5 は今日・12/6 00:00 JST（15:00 UTC）の 12/5 は過ぎた日
    const at = (iso: string) => view({ now: new Date(iso), reply: createDraft(createInput({ due_on: "2026-12-05" })) });
    expect(act(at("2026-12-05T14:59:00Z"), "press")?.off).toBe(false);
    expect(act(at("2026-12-05T15:00:00Z"), "press")?.off).toBe(true);
    expect(at("2026-12-05T15:00:00Z").facts[2]).toEqual({
      label: "期限",
      value: "12/5（土）",
      mark: { tone: "bad", text: "過ぎた日です" },
    });
  });

  it("K1521-CARD-010 題名に HTML・スクリプトの字：値は書いたままの字（削らない・変えない）・開く先は字を符号化して入れる", () => {
    const evil = `<img src=x onerror=alert(1)>見積もり & "請求"`;
    const v = view({ reply: createDraft(createInput({ title: evil })) });
    expect(v.facts[0]).toEqual({ label: "題名", value: evil });
    expect(act(v, "open")).toMatchObject({
      path: "/tickets",
      query: [
        ["new", "1"],
        ["title", evil],
      ],
    });
  });

  it("K1521-CARD-011 カードの部品は字を HTML として入れない（dangerouslySetInnerHTML・innerHTML などを使わない）", () => {
    for (const f of ["confirm-card.tsx", "confirm-shape.ts", "confirm-kinds.ts", "use-confirm-card.ts", "main.tsx"]) {
      const src = readFileSync(fileURLToPath(new URL(`../cards/confirm/${f}`, import.meta.url)), "utf8");
      expect(src, f).not.toMatch(/dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML/);
    }
  });

  it("K1521-CARD-012 「作る」と「もう一度送る」は同じ道具を下書きの input＋direct: true＋同じ合言葉で呼ぶ・下書きでない答えには押す呼びが無い", () => {
    const r = createDraft();
    const call = { name: "create_ticket", arguments: { ...createInput(), direct: true, draft_token: TOKEN } };
    expect(pressCall("create_ticket", r)).toEqual(call);
    expect(pressCall("create_ticket", r)).toEqual(call);
    expect(pressCall("create_ticket", bad(503, "E-PAGE-003", "x"))).toBeNull();
    expect(pressCall("create_ticket", ok({ data: { id: NEW_ID } }))).toBeNull();
  });

  it("K1521-CARD-013 押して答えを待つ間（cf-sending）：主はカードが処理中（busy）・「作っています…」は押せない・「Kaname で開く」も押せない・注「閉じても作るのは 1 回だけです」", () => {
    const v = view({ reply: createDraft(), phase: { at: "sending" } });
    expect(v.state).toBe("sending");
    expect(v.busy).toBe(true);
    expect(v.facts).toEqual(DRAFT_FACTS);
    expect(v.acts).toEqual([
      { ...OPEN, off: true, ...OPEN_CREATE },
      { key: "press", label: "作っています…", variant: "primary", off: true },
    ]);
    expect(v.note).toBe("閉じても作るのは 1 回だけです");
  });

  it("K1521-CARD-014 作った後（cf-created）：番号と題名・札「作りました」・値 3 つ・鈴の 1 文と記録の字（下絵の字）・開く先は作ったチケット・押す操作は無い", () => {
    const pressed = ok({ data: { id: NEW_ID, number: "EG-129", title: T128.title } });
    expect(view({ reply: createDraft(), phase: { at: "pressed", reply: pressed } })).toEqual({
      ...EMPTY,
      state: "done",
      title: `EG-129 ${T128.title}`,
      sub: null,
      badge: { tone: "success", text: "作りました" },
      facts: DRAFT_FACTS.slice(1),
      acts: [{ ...OPEN, path: `/tickets/${NEW_ID}` }],
      sent: "佐藤さんに鈴で知らせました。記録：あなた（Claude から）が作った・12/06 10:42",
    });
    // 担当者の名前が labels に無い（担当者なしも同じ）なら鈴の 1 文を付けない
    const noName = view({
      reply: createDraft(createInput(), { labels: {} }),
      phase: { at: "pressed", reply: pressed },
    });
    expect(noName.sent).toBe("記録：あなた（Claude から）が作った・12/06 10:42");
  });

  it("K1521-CARD-015 開き直した時に押した答えの控え（memory.done）があれば作った後の形（もう一度作れない）・記録の時刻は押した時", () => {
    const pressed = ok({ data: { id: NEW_ID, number: "EG-129", title: T128.title } });
    // 押したのは 12/06 09:15（日本）＝ 00:15 UTC。開き直した今（10:42）ではなく押した時の時刻を出す
    const v = view({
      reply: createDraft(),
      memory: { last: null, done: { reply: pressed, at: "2026-12-06T00:15:00Z" } },
    });
    expect(v.state).toBe("done");
    expect(v.badge).toEqual({ tone: "success", text: "作りました" });
    expect(act(v, "press")).toBeUndefined();
    expect(v.sent).toBe("佐藤さんに鈴で知らせました。記録：あなた（Claude から）が作った・12/06 09:15");
  });

  it("K1521-CARD-016 押したが届かない（cf-send-error）：知らせ「作れませんでした」・値はそのまま・「もう一度送る」", () => {
    const v = view({ reply: createDraft(), phase: { at: "lost" } });
    expect(v.state).toBe("send-error");
    expect(v.facts).toEqual(DRAFT_FACTS);
    expect(v.callout).toEqual({
      title: "作れませんでした",
      body: "Kaname とつながりませんでした。チケットはまだできていません",
    });
    expect(v.acts).toEqual([
      { ...OPEN, ...OPEN_CREATE },
      { key: "retry", label: "もう一度送る", variant: "primary", off: false },
    ]);
  });

  it("K1521-CARD-017 押した答えが 503・429：送れなかった形で知らせの本文は道具の字", () => {
    for (const [s, text] of [
      [503, "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）"],
      [429, "混み合っています。1 分ほど待ってからもう一度お試しください"],
    ] as const) {
      const v = view({ reply: createDraft(), phase: { at: "pressed", reply: bad(s, null, text) } });
      expect(v.state).toBe("send-error");
      expect(v.callout).toEqual({ title: "作れませんでした", body: text });
      expect(act(v, "retry")?.off).toBe(false);
    }
  });
});

describe("K-1521 断り・ログイン・プラン（どの道具でも同じ）", () => {
  const AUTH: ConfirmView = {
    ...EMPTY,
    state: "auth",
    title: "Kaname へのログインが切れました",
    sub: "もう一度ログインすると、この下書きの続きから使えます。下書きはまだ Kaname に書いていません",
    facts: [],
    acts: [{ key: "login", label: "Kaname にログインする", variant: "primary", off: false, path: "/login" }],
  };
  const t401 = bad(401, null, "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください");

  it("K1521-CARD-018 下書きの答えが 401（cf-auth）：ログインし直す形", () => {
    expect(view({ args: createInput(), reply: t401 })).toEqual(AUTH);
  });

  it("K1521-CARD-019 押した答えが 401 でも同じ形", () => {
    expect(view({ reply: createDraft(), phase: { at: "pressed", reply: t401 } })).toEqual(AUTH);
  });

  it("K1521-CARD-020 下書きの呼びがプランで断られた（cf-off-plan）：入力から読める値だけ・「作る」は押せない＋プランの理由", () => {
    for (const reply of [planText("作る"), { ...planText("作る"), content: [] }]) {
      const v = view({ args: createInput(), reply });
      expect(v.state).toBe("off-plan");
      expect(v.title).toBe("チケットを作る");
      expect(v.facts).toEqual([
        { label: "題名", value: T128.title },
        { label: "期限", value: "12/11（金）" },
      ]);
      expect(v.acts).toEqual([
        { ...OPEN, ...OPEN_CREATE },
        { key: "press", label: "作る", variant: "primary", off: true },
      ]);
      expect(v.why).toBe(PLAN_WHY_CREATE);
    }
  });

  it("K1521-CARD-021 下書きの後にプランが閉じ、押した答えがプランの断り：値はそのまま・押せない＋プランの理由", () => {
    const v = view({ reply: createDraft(), phase: { at: "pressed", reply: planText("作る") } });
    expect(v.state).toBe("off-plan");
    expect(v.facts).toEqual(DRAFT_FACTS);
    expect(act(v, "press")?.off).toBe(true);
    expect(v.why).toBe(PLAN_WHY_CREATE);
  });

  it("K1521-CARD-022 作るの下書きが can_apply 偽（cf-off-role・閲覧のみ）：押す前に値はそのまま・「作る」は押せない＋理由は reason のまま", () => {
    const v = view({ reply: createDraft(createInput(), { can_apply: false, reason: VIEWER_REASON }) });
    expect(v.state).toBe("draft");
    expect(v.facts).toEqual(DRAFT_FACTS);
    expect(act(v, "press")).toEqual({ key: "press", label: "作る", variant: "primary", off: true });
    expect(v.why).toBe(VIEWER_REASON);
    expect(v.callout).toBeNull();
  });

  it("K1521-CARD-023 下書きの呼びが 403（渡せる種類が無い E-HND-002・役割の話でない）：入力から読める値・押せない＋理由は道具の字だけ", () => {
    const v = view({
      tool: "create_ticket_handover",
      args: handInput(),
      reply: bad(403, "E-HND-002", "このチケットでは、この操作はできません"),
    });
    expect(v.state).toBe("refused");
    expect(v.title).toBe("チケットを渡す");
    expect(v.facts).toEqual([
      { label: "一言", value: REASON },
      { label: "期限", value: "12/15（火）" },
    ]);
    expect(act(v, "press")).toEqual({ key: "press", label: "渡す", variant: "primary", off: true });
    expect(v.why).toBe("このチケットでは、この操作はできません");
  });

  it("K1521-CARD-024 開けない（cf-notfound・404）：チケットの道具は「チケットを開けません」と探す・依頼の道具は「依頼を開けません」・押した答えの 404 も同じ・字は下絵（本文を使わない）", () => {
    const nf = bad(404, "NOT_FOUND", "見つかりません（消されたか、見る権限がありません）");
    expect(view({ tool: "create_ticket_handover", args: handInput(), reply: nf })).toEqual({
      ...EMPTY,
      state: "notfound",
      title: "チケットを開けません",
      sub: "そのチケットは見つからないか、見る権限がありません。番号を確かめて、会話でもう一度頼んでください",
      facts: [],
      acts: [{ ...OPEN, label: "Kaname でチケットを探す", path: "/tickets" }],
    });
    const r = view({ tool: "accept_client_request", args: { id: "r1" }, reply: nf });
    expect(r.title).toBe("依頼を開けません");
    expect(r.sub).toBe("その依頼は見つからないか、見る権限がありません。番号を確かめて、会話でもう一度頼んでください");
    expect(r.acts).toEqual([{ ...OPEN, label: "Kaname で依頼を探す", path: "/requests" }]);
    // 下書きに番号が在れば下絵 cf-notfound の字（「EG-140 は見つからないか、…」）
    const pressed = view({ tool: "update_ticket", reply: updateDraft(), phase: { at: "pressed", reply: nf } });
    expect(pressed.state).toBe("notfound");
    expect(pressed.sub).toBe(
      "EG-128 は見つからないか、見る権限がありません。番号を確かめて、会話でもう一度頼んでください",
    );
  });

  it("K1521-CARD-025 下書きが読めない（503・500）：「下書きを読めませんでした」・本文は道具の字・「もう一度読む」は同じ道具を同じ引数で", () => {
    const text = "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）";
    expect(view({ tool: "update_ticket", args: updateInput, reply: bad(503, "E-PAGE-003", text) })).toEqual({
      ...EMPTY,
      state: "read-error",
      title: "下書きを読めませんでした",
      sub: text,
      facts: [],
      acts: [{ key: "reread", label: "もう一度読む", variant: "primary", off: false }],
    });
    expect(view({ tool: "update_ticket", args: updateInput, reply: bad(500, null, "x") }).state).toBe("read-error");
    expect(rereadCall("update_ticket", updateInput)).toEqual({ name: "update_ticket", arguments: updateInput });
  });

  it("K1521-CARD-026 押した答えが 422・400：知らせ（失敗の題＋道具の字）・押せない＋「直す所を会話で Claude に伝えてください」", () => {
    const text = "入力を受け付けられませんでした（due_on：日付の形ではありません）";
    for (const s of [422, 400]) {
      const v = view({ reply: createDraft(), phase: { at: "pressed", reply: bad(s, "VALIDATION_ERROR", text) } });
      expect(v.state).toBe("refused");
      expect(v.callout).toEqual({ title: "作れませんでした", body: text });
      expect(act(v, "press")?.off).toBe(true);
      expect(v.why).toBe("直す所を会話で Claude に伝えてください");
    }
  });

  it("K1521-CARD-027 断りに open_url（管理者として招くは Kaname で）：理由は道具の字・「Kaname で開く」はその住所", () => {
    const text = "管理者として招くのは Kaname で行ってください：https://kaname.test/members";
    const reply: ToolReply = {
      isError: true,
      structuredContent: { status: 403, code: "STEP_UP_REQUIRED", open_url: "https://kaname.test/members" },
      content: [{ type: "text", text }],
    };
    const v = view({ tool: "invite_members", args: { emails: ["a@example.com"], role_key: "admin" }, reply });
    expect(v.state).toBe("refused");
    expect(v.why).toBe(text);
    expect(act(v, "open")?.path).toBe("https://kaname.test/members");
    expect(act(v, "press")?.off).toBe(true);
  });
});

describe("K-1521 直に作った・控えの鍵", () => {
  it("K1521-CARD-056 「そのまま作って」で直に作った答え（下書きなし）：作った後の形・値は入力から読める物だけ", () => {
    const v = view({
      args: { ...createInput(), direct: true },
      reply: ok({ data: { id: NEW_ID, number: "EG-129", title: T128.title } }),
    });
    expect(v.state).toBe("done");
    expect(v.title).toBe(`EG-129 ${T128.title}`);
    expect(v.badge).toEqual({ tone: "success", text: "作りました" });
    expect(v.facts).toEqual([{ label: "期限", value: "12/11（金）" }]);
    expect(v.acts).toEqual([{ ...OPEN, path: `/tickets/${NEW_ID}` }]);
  });

  it("K1521-CARD-057 押した答えの控えの鍵：合言葉 → request_id → 道具の名前と input の順・同じ下書きは同じ鍵・違う下書きは違う鍵", () => {
    expect(memoryKey("create_ticket", createInput(), createDraft())).toBe(`kaname.confirm.done.${TOKEN}`);
    expect(
      memoryKey("invite_members", null, ok({ sent: false, draft: { emails: ["a@example.com"], request_id: "r-1" } })),
    ).toBe("kaname.confirm.done.r-1");
    const a = memoryKey("create_ticket_handover", handInput(), handDraft());
    expect(a).toBe(memoryKey("create_ticket_handover", handInput(), handDraft()));
    expect(a).not.toBe(memoryKey("create_ticket_handover", handInput(), handDraft(handInput({ reason: "別の理由" }))));
    expect(a.startsWith("kaname.confirm.done.create_ticket_handover.")).toBe(true);
  });
});

describe("K-1521 器の名前・役割の断り・取りやめ", () => {
  it("K1521-CARD-058 器が道具の名前を渡さない（tool null）：作るの下書きは draft.tool で決まり、名前の分からない答えは開くだけ", () => {
    // 作るの下書き：draft.tool で決まる
    expect(view({ tool: null, reply: createDraft() }).state).toBe("draft");
    // 招く（draft に tool が無い）・戻すの答え・下書きの呼びの断り（draft が無い）は unknown
    const unknown = {
      ...EMPTY,
      state: "unknown",
      title: "この下書きは表示できません",
      sub: "Kaname で開いて確かめてください",
      facts: [],
      acts: [{ ...OPEN, path: "/" }],
    };
    const inviteDraft = ok({
      sent: false,
      draft: { emails: ["a@example.com"], role_key: "member", request_id: "r-1" },
    });
    expect(view({ tool: null, reply: inviteDraft })).toEqual(unknown);
    expect(view({ tool: null, args: { ticket_id: T128.id }, reply: ok({ data: { version: 5 } }) })).toEqual(unknown);
    expect(view({ tool: null, args: createInput(), reply: planText("作る") })).toEqual(unknown);
    // 答えがまだ：題は共通の字・開くを off で 1 つ
    expect(view({ tool: null, args: createInput() })).toEqual({
      ...EMPTY,
      state: "loading",
      title: "下書きを読み込んでいます",
      sub: null,
      facts: [],
      acts: [{ ...OPEN, off: true, path: "/" }],
      skel: true,
    });
    // 名前が null の取りやめ・つなぎの失敗：K-1519 の cancelled・failed の形（読み込み中にしない）
    expect(view({ tool: null, args: createInput(), stopped: "cancelled" })).toEqual({
      ...EMPTY,
      state: "cancelled",
      title: "読み込みを取りやめました",
      sub: "もう一度読むと、下書きを表示します。",
      facts: [],
      acts: [
        { key: "reread", label: "もう一度読む", variant: "outlined", off: true },
        { ...OPEN, path: "/" },
      ],
    });
    expect(view({ tool: null, args: createInput(), stopped: "failed" })).toEqual({
      ...EMPTY,
      state: "failed",
      title: "カードを表示できませんでした",
      sub: "Claude の会話の中で開き直してください。",
      facts: [],
      acts: [],
    });
  });

  it("K1521-CARD-059 押した答えが 403 FORBIDDEN（役割が足りない）：値はそのまま・押せない＋道具の字と役割の理由", () => {
    const v = view({
      reply: createDraft(),
      phase: { at: "pressed", reply: bad(403, "FORBIDDEN", "この操作をする権限がありません") },
    });
    expect(v.state).toBe("refused");
    expect(v.facts).toEqual(DRAFT_FACTS);
    expect(act(v, "press")?.off).toBe(true);
    expect(v.why).toBe(`この操作をする権限がありません。${ROLE_WHY}`);
  });

  it("K1521-CARD-060 読み込みの取りやめ（cancelled）は「もう一度読む」と開く・つなぎの失敗（failed）は操作なし・どちらも棒を出さない", () => {
    expect(view({ tool: "update_ticket", args: updateInput, stopped: "cancelled" })).toEqual({
      ...EMPTY,
      state: "cancelled",
      title: "読み込みを取りやめました",
      sub: "もう一度読むと、下書きを表示します。",
      facts: [],
      acts: [
        { key: "reread", label: "もう一度読む", variant: "outlined", off: false },
        { ...OPEN, path: `/tickets/${T128.id}` },
      ],
    });
    expect(view({ tool: "update_ticket", args: updateInput, stopped: "failed" })).toEqual({
      ...EMPTY,
      state: "failed",
      title: "カードを表示できませんでした",
      sub: "Claude の会話の中で開き直してください。",
      facts: [],
      acts: [],
    });
  });
});
