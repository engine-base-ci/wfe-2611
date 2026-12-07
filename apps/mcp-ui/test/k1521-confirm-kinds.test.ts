// K-1521「Claude の中のカード：作る・更新・渡すの確かめ」の単体の試験 2（更新・本文・完了・消す・戻す・渡す・答える・ゲスト・依頼・招く）：
//   道具ごとの下書き → カードの題・値・押す字・押せない理由・押した後の形と、押す呼び・出し直しを頼む字（apps/mcp-ui/cards/confirm/confirm-shape.ts）。
//   材料は ./k1521-confirm.fixture.ts。行 ID は 11_tickets/K-1521.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import { pressCall, redraftText, type ToolReply } from "../cards/confirm/confirm-shape";
import {
  T128,
  T121,
  NEW_ID,
  SATO,
  TANAKA,
  KEIRI,
  EIGYO,
  KIND,
  TOKEN,
  LABELS,
  ok,
  bad,
  updateInput,
  updateDraft,
  REASON,
  handInput,
  preview,
  handDraft,
  view,
  act,
  OPEN,
  EMPTY,
} from "./k1521-confirm.fixture";

describe("K-1521 更新の確かめ（update_ticket）", () => {
  it("K1521-CARD-028 直す案（cf-update）：題「直す：題名」・説明に番号・値は前 → 後・開く先はそのチケット・「直す」", () => {
    expect(view({ tool: "update_ticket", reply: updateDraft() })).toEqual({
      ...EMPTY,
      state: "draft",
      title: `直す：${T128.title}`,
      sub: "EG-128・直すと記録に「あなた（Claude から）」と変わった所が残ります",
      facts: [
        { label: "期限", before: "12/11（金）", value: "12/18（金）" },
        { label: "始める日", before: "12/7（月）", value: "12/14（月）" },
      ],
      acts: [
        { ...OPEN, path: `/tickets/${T128.id}` },
        { key: "press", label: "直す", variant: "primary", off: false },
      ],
    });
  });

  it("K1521-CARD-029 下書きに ticket が無い：題は「チケットを直す」・説明に番号を付けない・開く先は input の ticket_id", () => {
    const v = view({ tool: "update_ticket", reply: updateDraft({ ticket: undefined }) });
    expect(v.title).toBe("チケットを直す");
    expect(v.sub).toBe("直すと記録に「あなた（Claude から）」と変わった所が残ります");
    expect(act(v, "open")?.path).toBe(`/tickets/${T128.id}`);
  });

  it("K1521-CARD-030 変わる所が無い（cf-nochange）：値は入力の値に「（今のまま）」・「直す」は押せない＋下書きの reason", () => {
    const v = view({
      tool: "update_ticket",
      reply: updateDraft({
        input: { ticket_id: T128.id, due_on: "2026-12-18" },
        changes: [],
        can_apply: false,
        reason: "変わる所がありません",
      }),
    });
    expect(v.facts).toEqual([{ label: "期限", value: "12/18（金）（今のまま）" }]);
    expect(act(v, "press")?.off).toBe(true);
    expect(v.why).toBe("変わる所がありません");
  });

  it("K1521-CARD-031 直す権限が無い（can_apply 偽）：押せない＋下書きの reason・値はそのまま", () => {
    const v = view({
      tool: "update_ticket",
      reply: updateDraft({ can_apply: false, reason: "このチケットを直す権限がありません" }),
    });
    expect(act(v, "press")?.off).toBe(true);
    expect(v.why).toBe("このチケットを直す権限がありません");
    expect(v.facts).toHaveLength(2);
  });

  it("K1521-CARD-032 変わる欄が 6 つ：値は 5 つまで（前の 4 つ＋「ほか 2 件」）・欄の名前は日本語・id と値は labels の名前・空は「なし」", () => {
    const changes = [
      { field: "due_on", before: "2026-12-11", after: "2026-12-18" },
      { field: "start_on", before: null, after: "2026-12-14" },
      { field: "priority", before: "normal", after: "high" },
      { field: "kind_id", before: KIND, after: "77777777-7777-4777-8777-000000000002" },
      { field: "estimate_minutes", before: 60, after: 90 },
      { field: "milestone_id", before: null, after: "88888888-8888-4888-8888-000000000001" },
    ];
    const labels = {
      [KIND]: "作業",
      "77777777-7777-4777-8777-000000000002": "問い合わせ",
      high: "高い",
      normal: "ふつう",
    };
    const v = view({ tool: "update_ticket", reply: updateDraft({ changes, labels }) });
    expect(v.facts).toEqual([
      { label: "期限", before: "12/11（金）", value: "12/18（金）" },
      { label: "始める日", before: "なし", value: "12/14（月）" },
      { label: "優先", before: "ふつう", value: "高い" },
      { label: "種別", before: "作業", value: "問い合わせ" },
      { label: "ほか", value: "2 件" },
    ]);
  });

  it("K1521-CARD-033 押すと先に別の人が直していた（cf-conflict・409）：知らせ＋「出し直してもらう」・注・値はそのまま", () => {
    const text = "ほかの人が先に期限を変えました。開き直してから、もう一度変えてください";
    const v = view({
      tool: "update_ticket",
      reply: updateDraft(),
      phase: { at: "pressed", reply: bad(409, "E-DUE-008", text) },
    });
    expect(v.state).toBe("conflict");
    expect(v.callout).toEqual({ title: "直せませんでした", body: `${text}。Kaname には何も書いていません` });
    expect(v.acts).toEqual([
      { ...OPEN, path: `/tickets/${T128.id}` },
      { key: "redraft", label: "出し直してもらう", variant: "primary", off: false },
    ]);
    expect(v.note).toBe("今の値で案を作り直すよう会話に送ります");
    expect(v.facts).toHaveLength(2);
  });

  it("K1521-CARD-034 「出し直してもらう」が会話に送る字（番号が無ければ「このチケット」）", () => {
    expect(redraftText("update_ticket", updateDraft())).toBe("EG-128 の直す案を、今の値でもう一度作ってください");
    expect(redraftText("update_ticket", updateDraft({ ticket: undefined }))).toBe(
      "このチケットの直す案を、今の値でもう一度作ってください",
    );
    expect(redraftText("create_ticket_handover", handDraft())).toBe(
      "EG-121 の渡す案を、今の値でもう一度作ってください",
    );
  });

  it("K1521-CARD-035 直した後（cf-updated）：番号と題名・札「直しました」・値は前 → 後・記録の字に変えた欄", () => {
    const pressed = ok({ data: { ticket: { id: T128.id, number: "EG-128", title: T128.title }, changed: true } });
    const v = view({ tool: "update_ticket", reply: updateDraft(), phase: { at: "pressed", reply: pressed } });
    expect(v.state).toBe("done");
    expect(v.title).toBe(`EG-128 ${T128.title}`);
    expect(v.badge).toEqual({ tone: "success", text: "直しました" });
    expect(v.facts).toEqual([
      { label: "期限", before: "12/11（金）", value: "12/18（金）" },
      { label: "始める日", before: "12/7（月）", value: "12/14（月）" },
    ]);
    expect(v.sent).toBe("記録：あなた（Claude から）が期限・始める日を変えた・12/06 10:42");
    expect(v.acts).toEqual([{ ...OPEN, path: `/tickets/${T128.id}` }]);
  });

  it("K1521-CARD-036 「直す」は同じ道具を下書きの input（読んだ値つき）＋direct＋合言葉で呼ぶ", () => {
    expect(pressCall("update_ticket", updateDraft())).toEqual({
      name: "update_ticket",
      arguments: { ...updateInput, direct: true, draft_token: TOKEN },
    });
  });
});

describe("K-1521 本文・完了・消す・戻す", () => {
  const body = (over: Record<string, unknown> = {}) =>
    ok({
      draft: {
        tool: "update_ticket_body",
        input: { ticket_id: T128.id, version: 3, doc: { type: "doc" } },
        can_apply: true,
        draft_token: TOKEN,
        ticket: T128,
        ...over,
      },
    });
  const complete = (over: Record<string, unknown> = {}) =>
    ok({
      draft: {
        tool: "complete_ticket",
        input: { ticket_id: T128.id },
        can_apply: true,
        draft_token: TOKEN,
        ticket: T128,
        ...over,
      },
    });
  const del = (impact: Record<string, unknown>, children = "cascade") =>
    ok({
      draft: {
        tool: "delete_ticket",
        input: { ticket_id: T128.id, children },
        impact,
        can_apply: true,
        draft_token: TOKEN,
        ticket: T128,
      },
    });
  const UNTIL = "2027-01-05T03:00:00Z";

  it("K1521-CARD-037 本文の下書き：題「本文を書く：題名」・値「版 3 に重ねて書きます」・「書く」・書いた後は「書きました」", () => {
    const v = view({ tool: "update_ticket_body", reply: body() });
    expect(v.title).toBe(`本文を書く：${T128.title}`);
    expect(v.facts).toEqual([{ label: "本文", value: "版 3 に重ねて書きます" }]);
    expect(act(v, "press")).toEqual({ key: "press", label: "書く", variant: "primary", off: false });
    const done = view({
      tool: "update_ticket_body",
      reply: body(),
      phase: { at: "pressed", reply: ok({ data: { version: 4, changed: true } }) },
    });
    expect(done.badge).toEqual({ tone: "success", text: "書きました" });
    expect(done.sent).toBe("記録：あなた（Claude から）が本文を書いた・12/06 10:42");
  });

  it("K1521-CARD-038 完了の下書き：題「完了にする：題名」・値なし・「完了にする」／完了にできない（can_apply 偽）は押せない＋reason", () => {
    const v = view({ tool: "complete_ticket", reply: complete() });
    expect(v.title).toBe(`完了にする：${T128.title}`);
    expect(v.facts).toEqual([]);
    expect(act(v, "press")?.label).toBe("完了にする");
    const off = view({
      tool: "complete_ticket",
      reply: complete({ can_apply: false, reason: "このチケットは完了にできません" }),
    });
    expect(act(off, "press")?.off).toBe(true);
    expect(off.why).toBe("このチケットは完了にできません");
    const done = view({
      tool: "complete_ticket",
      reply: complete(),
      phase: { at: "pressed", reply: ok({ data: { ticket: { number: "EG-128", title: T128.title } } }) },
    });
    expect(done.badge).toEqual({ tone: "success", text: "完了にしました" });
  });

  it("K1521-CARD-039 消す下書き：値は子と孫の数・子の扱い・戻せる期限・「消す」は danger／子と孫 0 は「なし」で子の扱いを出さない", () => {
    const v = view({ tool: "delete_ticket", reply: del({ children: 2, descendants: 5, restorable_until: UNTIL }) });
    expect(v.title).toBe(`消す：${T128.title}`);
    expect(v.sub).toBe("EG-128・消すと 30 日の間は Kaname で戻せます。記録に「あなた（Claude から）」と残ります");
    expect(v.facts).toEqual([
      { label: "子と孫", value: "5 件" },
      { label: "子の扱い", value: "子と孫も消す" },
      { label: "戻せる期限", value: "1/5（火）" },
    ]);
    expect(act(v, "press")).toEqual({ key: "press", label: "消す", variant: "danger", off: false });
    const two = (c: string) =>
      view({ tool: "delete_ticket", reply: del({ children: 2, descendants: 2, restorable_until: UNTIL }, c) }).facts[1];
    expect(two("move")).toEqual({ label: "子の扱い", value: "上のチケットへ移す" });
    expect(two("detach")).toEqual({ label: "子の扱い", value: "つながりを外して残す" });
    expect(
      view({ tool: "delete_ticket", reply: del({ children: 0, descendants: 0, restorable_until: UNTIL }) }).facts,
    ).toEqual([
      { label: "子と孫", value: "なし" },
      { label: "戻せる期限", value: "1/5（火）" },
    ]);
  });

  it("K1521-CARD-040 消した後：札「消しました」・送った後の字は戻せる期限", () => {
    const v = view({
      tool: "delete_ticket",
      reply: del({ children: 0, descendants: 0, restorable_until: UNTIL }),
      phase: { at: "pressed", reply: ok({ data: { id: T128.id, deleted_count: 1, restorable_until: UNTIL } }) },
    });
    expect(v.badge).toEqual({ tone: "success", text: "消しました" });
    expect(v.sent).toBe("1/5（火）までは Kaname で戻せます");
  });

  it("K1521-CARD-041 戻す 2 つ（restore_ticket_version・restore_ticket_items）の答えは下書きでなく戻した後の形・断りは理由", () => {
    for (const tool of ["restore_ticket_version", "restore_ticket_items"]) {
      expect(view({ tool, args: { ticket_id: T128.id, version: 2 }, reply: ok({ data: { version: 5 } }) })).toEqual({
        ...EMPTY,
        state: "done",
        title: "戻しました",
        sub: null,
        badge: { tone: "success", text: "戻しました" },
        facts: [],
        acts: [{ ...OPEN, path: `/tickets/${T128.id}` }],
        sent: "記録：あなた（Claude から）が戻した・12/06 10:42",
      });
    }
    const refused = view({
      tool: "restore_ticket_version",
      args: { ticket_id: T128.id },
      reply: bad(409, "CONFLICT", "版が変わりました"),
    });
    expect(refused.state).toBe("refused");
    expect(refused.why).toBe("版が変わりました");
  });
});

describe("K-1521 渡すの確かめ（create_ticket_handover・answer_ticket_handover・update_ticket_guest_shares）", () => {
  it("K1521-CARD-042 渡す下書き（cf-handoff）：題「渡す：題名」・値は相手（グループ）・一言・期限（返事の期限・欄名は下絵の字）・「渡す」", () => {
    expect(view({ tool: "create_ticket_handover", reply: handDraft() })).toEqual({
      ...EMPTY,
      state: "draft",
      title: `渡す：${T121.title}`,
      sub: "EG-121・渡すと相手に Kaname の帯と鈴で届き、記録に「あなた（Claude から）」と残ります",
      facts: [
        { label: "相手", value: "佐藤（経理）" },
        { label: "一言", value: REASON },
        { label: "期限", value: "12/15（火）" },
      ],
      acts: [
        { ...OPEN, path: `/tickets/${T121.id}` },
        { key: "press", label: "渡す", variant: "primary", off: false },
      ],
    });
  });

  it("K1521-CARD-043 返事の期限が無い入力は下見の既定・グループへ渡すは「経理（グループ）」", () => {
    const noDue = { ticket_id: T121.id, kind: "pass", to_member_id: SATO, reason: REASON };
    expect(view({ tool: "create_ticket_handover", reply: handDraft(noDue) }).facts[2]).toEqual({
      label: "期限",
      value: "12/9（水）",
    });
    const toGroup = {
      ticket_id: T121.id,
      kind: "offer",
      to_scope_id: KEIRI,
      reason: REASON,
      reply_due: "2026-12-15T09:00:00+09:00",
    };
    expect(view({ tool: "create_ticket_handover", reply: handDraft(toGroup) }).facts[0]).toEqual({
      label: "相手",
      value: "経理（グループ）",
    });
  });

  it("K1521-CARD-044 相手が受け取れない（cf-off-target）：候補にいない（名前が分かれば外れたメンバー）・止まっている・招待中・自分は押せない＋理由", () => {
    const with_ = (cands: unknown[]) =>
      view({
        tool: "create_ticket_handover",
        reply: handDraft(handInput({ to_member_id: TANAKA }), preview({ candidates: cands })),
      });
    const gone = with_(preview().candidates as unknown[]);
    expect(gone.facts[0]).toEqual({ label: "相手", value: "—" });
    expect(act(gone, "press")?.off).toBe(true);
    expect(gone.why).toBe("選んだ相手には渡せません（渡せる人の中にいません）。会話で別の相手を伝えてください");
    // 候補にいない相手の名前が labels に在れば、下絵 cf-off-target の字（外れたメンバー）
    const left = view({
      tool: "create_ticket_handover",
      reply: ok({
        draft: {
          tool: "create_ticket_handover",
          input: handInput({ to_member_id: TANAKA }),
          preview: preview(),
          ticket: T121,
          labels: { [TANAKA]: "田中" },
        },
      }),
    });
    expect(left.facts[0]).toEqual({ label: "相手", value: "田中（外れたメンバー）" });
    expect(act(left, "press")?.off).toBe(true);
    expect(left.why).toBe("田中さんはこのワークスペースから外れたため、渡せません。会話で別の相手を伝えてください");
    const c = (state: string, extra: Record<string, unknown> = {}) => [
      { id: TANAKA, name: "田中", group: { id: EIGYO, name: "営業" }, state, ...extra },
    ];
    expect(with_(c("suspended")).why).toBe("田中さんは止まっているため、渡せません。会話で別の相手を伝えてください");
    expect(with_(c("invited")).why).toBe("田中さんは招待中のため、渡せません。会話で別の相手を伝えてください");
    expect(with_(c("active", { self: true })).why).toBe("自分には渡せません。会話で別の相手を伝えてください");
    expect(act(with_(c("invited")), "press")?.off).toBe(true);
    expect(act(with_(c("active")), "press")?.off).toBe(false);
  });

  it("K1521-CARD-045 チケットが渡せない（止まり・待っている渡し・できない種類）：押せない＋正本の字（種類 → 止まり → 相手の順）", () => {
    const w = (pv: Record<string, unknown>, input = handInput()) =>
      view({ tool: "create_ticket_handover", reply: handDraft(input, preview(pv)) }).why;
    expect(w({ blocked: "waiting", waiting: { to: { id: "x", name: "鈴木" } } })).toBe(
      "いま鈴木さんの返事を待っています。先にその渡しを取り消してください",
    );
    expect(w({ blocked: "ai_running" })).toBe("AI の実行（承認）が終わってから渡してください");
    expect(w({ blocked: "approval" })).toBe("AI の実行（承認）が終わってから渡してください");
    expect(w({ blocked: "closed" })).toBe("完了した・消したチケットは渡せません");
    expect(w({ kinds: ["pass"], blocked: "closed" }, handInput({ kind: "distribute" }))).toBe(
      "このチケットでは、この操作はできません",
    );
    expect(w({ blocked: "closed", candidates: [] })).toBe("完了した・消したチケットは渡せません");
  });

  it("K1521-CARD-046 渡した後（cf-handed）：札「返事待ち」・値は相手と期限・送った後の字", () => {
    const pressed = ok({
      data: {
        id: "h1",
        state: "waiting",
        to: { id: SATO, name: "佐藤" },
        to_scope: null,
        reply_due: "2026-12-15T00:00:00Z",
      },
    });
    expect(
      view({ tool: "create_ticket_handover", reply: handDraft(), phase: { at: "pressed", reply: pressed } }),
    ).toEqual({
      ...EMPTY,
      state: "done",
      title: `EG-121 ${T121.title}`,
      sub: null,
      badge: { tone: "warning", text: "返事待ち" },
      facts: [
        { label: "相手", value: "佐藤" },
        { label: "期限", value: "12/15（火）" },
      ],
      acts: [{ ...OPEN, path: `/tickets/${T121.id}` }],
      sent: "佐藤さんに渡しました。受ける・断るの返事は Kaname の鈴で届きます。取り消し・催促は Kaname で",
    });
  });

  it("K1521-CARD-047 「渡す」は同じ道具を input＋direct: true で呼ぶ（合言葉の欄は付けない）・押すと先に渡しがあった 409 は出し直しの形", () => {
    expect(pressCall("create_ticket_handover", handDraft())).toEqual({
      name: "create_ticket_handover",
      arguments: { ...handInput(), direct: true },
    });
    const text = "いま鈴木さんの返事を待っています。先にその渡しを取り消してください";
    const v = view({
      tool: "create_ticket_handover",
      reply: handDraft(),
      phase: { at: "pressed", reply: bad(409, "E-HND-004", text) },
    });
    expect(v.state).toBe("conflict");
    expect(v.callout).toEqual({ title: "渡せませんでした", body: `${text}。Kaname には何も書いていません` });
  });

  it("K1521-CARD-048 受ける／断るの下書き：題・値（渡した人・一言・断る理由）・「受ける」は primary・「断る」は danger・受けた後と断った後", () => {
    const h = { id: "h1", state: "waiting", from: { id: "m9", name: "鈴木" }, reason: "出張のため" };
    const d = (input: Record<string, unknown>, hs: unknown[] = [h]) =>
      ok({
        draft: {
          tool: "answer_ticket_handover",
          input: { ticket_id: T121.id, handover_id: "h1", ...input },
          handovers: hs,
          ticket: T121,
        },
      });
    const acc = view({ tool: "answer_ticket_handover", reply: d({ decision: "accept" }) });
    expect(acc.title).toBe(`渡しを受ける：${T121.title}`);
    expect(acc.facts).toEqual([
      { label: "渡した人", value: "鈴木" },
      { label: "一言", value: "出張のため" },
    ]);
    expect(act(acc, "press")).toEqual({
      key: "press",
      label: "受ける",
      variant: "primary",
      off: false,
    });
    const dec = view({
      tool: "answer_ticket_handover",
      reply: d({ decision: "decline", decline_reason: "手が空いていません" }),
    });
    expect(dec.title).toBe(`渡しを断る：${T121.title}`);
    expect(dec.facts[2]).toEqual({ label: "断る理由", value: "手が空いていません" });
    expect(act(dec, "press")).toEqual({ key: "press", label: "断る", variant: "danger", off: false });
    const accDone = view({
      tool: "answer_ticket_handover",
      reply: d({ decision: "accept" }),
      phase: { at: "pressed", reply: ok({ data: { state: "accepted" } }) },
    });
    expect(accDone.badge).toEqual({ tone: "success", text: "受けました" });
    expect(accDone.sent).toBe("鈴木さんに鈴で知らせました");
    const decDone = view({
      tool: "answer_ticket_handover",
      reply: d({ decision: "decline" }),
      phase: { at: "pressed", reply: ok({ data: { state: "declined" } }) },
    });
    expect(decDone.badge).toEqual({ tone: "success", text: "断りました" });
  });

  it("K1521-CARD-049 答える渡しがもう決まっている・見つからない：押せない＋正本の字", () => {
    const d = (hs: unknown[]) =>
      ok({
        draft: {
          tool: "answer_ticket_handover",
          input: { ticket_id: T121.id, handover_id: "h1", decision: "accept" },
          handovers: hs,
          ticket: T121,
        },
      });
    for (const hs of [[{ id: "h1", state: "accepted", from: { name: "鈴木" } }], []]) {
      const v = view({ tool: "answer_ticket_handover", reply: d(hs) });
      expect(act(v, "press")?.off).toBe(true);
      expect(v.why).toBe("この渡しはもう決まっています（受けた・断った・取り消された）");
    }
  });

  it("K1521-CARD-050 ゲストに見せる相手を変える：値は見せる・外す（名前は labels）・「見せる」は danger・変えた後", () => {
    const G1 = "99999999-9999-4999-8999-000000000001";
    const G2 = "99999999-9999-4999-8999-000000000002";
    const d = (add: string[], remove: string[]) =>
      ok({
        draft: {
          tool: "update_ticket_guest_shares",
          input: { ticket_id: T128.id, add, remove },
          current: [],
          ticket: T128,
          labels: { [G1]: "セイコー商事", [G2]: "山田商事" },
        },
      });
    const v = view({ tool: "update_ticket_guest_shares", reply: d([G1], [G2]) });
    expect(v.title).toBe(`ゲストに見せる：${T128.title}`);
    expect(v.sub).toBe("EG-128・見せるとゲストのグループの人がこのチケットを見られます");
    expect(v.facts).toEqual([
      { label: "見せる", value: "セイコー商事" },
      { label: "外す", value: "山田商事" },
    ]);
    expect(act(v, "press")).toEqual({ key: "press", label: "見せる", variant: "danger", off: false });
    expect(view({ tool: "update_ticket_guest_shares", reply: d([G1], []) }).facts).toEqual([
      { label: "見せる", value: "セイコー商事" },
    ]);
    const done = view({
      tool: "update_ticket_guest_shares",
      reply: d([G1], []),
      phase: { at: "pressed", reply: ok({ data: { shared: [] } }) },
    });
    expect(done.badge).toEqual({ tone: "success", text: "変えました" });
  });
});

describe("K-1521 届いた依頼と招く", () => {
  const R1 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
  const request = { id: R1, title: "見積もりの依頼", state: "new" };
  const crDraft = (tool: string, input: Record<string, unknown>) =>
    ok({ draft: { tool, input: { id: R1, ...input }, request, labels: LABELS } });

  it("K1521-CARD-051 依頼を受ける下書き：題「依頼を受ける：依頼の題」・値 4 つ・開く先は依頼・受けた後は作ったチケットへ", () => {
    const input = { title: "見積もりの依頼", assignee_member_id: SATO, due_on: "2026-12-11", scope_id: KEIRI };
    const v = view({ tool: "accept_client_request", reply: crDraft("accept_client_request", input) });
    expect(v.title).toBe("依頼を受ける：見積もりの依頼");
    expect(v.facts).toEqual([
      { label: "題名", value: "見積もりの依頼" },
      { label: "担当者", value: "佐藤" },
      { label: "期限", value: "12/11（金）" },
      { label: "グループ", value: "経理" },
    ]);
    expect(act(v, "open")?.path).toBe(`/requests/${R1}`);
    expect(act(v, "press")?.label).toBe("受ける");
    const done = view({
      tool: "accept_client_request",
      reply: crDraft("accept_client_request", input),
      phase: { at: "pressed", reply: ok({ data: { ticket_id: NEW_ID, number: "EG-130" } }) },
    });
    expect(done.title).toBe("EG-130 見積もりの依頼");
    expect(done.badge).toEqual({ tone: "success", text: "受けました" });
    expect(done.sent).toBe("EG-130 を作りました。取引先に受けたことが届きます");
    expect(done.acts).toEqual([{ ...OPEN, path: `/tickets/${NEW_ID}` }]);
  });

  it("K1521-CARD-052 依頼を断る・返事する下書き：取引先に届く説明・「断る」は danger・「送る」・後は「取引先に届きました」", () => {
    const dec = view({
      tool: "decline_client_request",
      reply: crDraft("decline_client_request", { reason: "今月は受けられません" }),
    });
    expect(dec.title).toBe("依頼を断る：見積もりの依頼");
    expect(dec.sub).toBe("断る理由は取引先に届きます（取引先の画面とメール）");
    expect(dec.facts).toEqual([
      { label: "依頼", value: "見積もりの依頼" },
      { label: "断る理由", value: "今月は受けられません" },
    ]);
    expect(act(dec, "press")).toEqual({ key: "press", label: "断る", variant: "danger", off: false });
    const rep = view({
      tool: "reply_client_request",
      reply: crDraft("reply_client_request", { body: "来週お送りします" }),
    });
    expect(rep.title).toBe("依頼に返事する：見積もりの依頼");
    expect(rep.sub).toBe("返事は取引先に届きます（取引先の画面とメール）");
    expect(rep.facts).toEqual([
      { label: "依頼", value: "見積もりの依頼" },
      { label: "返事", value: "来週お送りします" },
    ]);
    expect(act(rep, "press")?.label).toBe("送る");
    for (const [tool, input, badge] of [
      ["decline_client_request", { reason: "x" }, "断りました"],
      ["reply_client_request", { body: "x" }, "送りました"],
    ] as const) {
      const done = view({
        tool,
        reply: crDraft(tool, input),
        phase: { at: "pressed", reply: ok({ data: { state: "declined" } }) },
      });
      expect(done.badge).toEqual({ tone: "success", text: badge });
      expect(done.sent).toBe("取引先に届きました");
    }
  });

  const REQ = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
  const invite = (over: Record<string, unknown> = {}): ToolReply =>
    ok({
      sent: false,
      draft: {
        emails: ["a@example.com", "b@example.com"],
        role_key: "member",
        scope: { id: EIGYO, name: "営業" },
        guest_group: null,
        message: "よろしくお願いします",
        request_id: REQ,
        ...over,
      },
    });

  it("K1521-CARD-053 招く下書き（invite_members・draft に tool が無い）：題「メールで招く」・値（宛て・役割・グループ・一言）・開く先は人の並び・「送る」", () => {
    const v = view({ tool: "invite_members", reply: invite() });
    expect(v.title).toBe("メールで招く");
    expect(v.sub).toBe("送ると相手にメールが届きます。記録に「あなた（Claude から）」と残ります");
    expect(v.facts).toEqual([
      { label: "宛て", value: "a@example.com ほか 1 人" },
      { label: "役割", value: "メンバー" },
      { label: "グループ", value: "営業" },
      { label: "一言", value: "よろしくお願いします" },
    ]);
    expect(v.acts).toEqual([
      { ...OPEN, path: "/members" },
      { key: "press", label: "送る", variant: "primary", off: false },
    ]);
    const guest = view({
      tool: "invite_members",
      reply: invite({
        emails: ["c@example.com"],
        role_key: "requester",
        scope: null,
        guest_group: { id: "g1", name: "セイコー商事" },
        message: null,
      }),
    });
    expect(guest.facts).toEqual([
      { label: "宛て", value: "c@example.com" },
      { label: "役割", value: "取引先" },
      { label: "グループ", value: "セイコー商事（ゲスト）" },
    ]);
  });

  it("K1521-CARD-054 招くの「送る」は send_invitations を下書きの宛て・役割・グループ・一言・request_id で呼ぶ（無い欄は付けない）", () => {
    expect(pressCall("invite_members", invite())).toEqual({
      name: "send_invitations",
      arguments: {
        emails: ["a@example.com", "b@example.com"],
        role_key: "member",
        scope_id: EIGYO,
        message: "よろしくお願いします",
        request_id: REQ,
      },
    });
    expect(
      pressCall(
        "invite_members",
        invite({ scope: null, guest_group: { id: "g1", name: "セイコー商事" }, message: null, role_key: "requester" }),
      ),
    ).toEqual({
      name: "send_invitations",
      arguments: {
        emails: ["a@example.com", "b@example.com"],
        role_key: "requester",
        guest_group_id: "g1",
        request_id: REQ,
      },
    });
  });

  it("K1521-CARD-055 招いた後：札「送りました」・送った後の字に人数", () => {
    const v = view({
      tool: "invite_members",
      reply: invite(),
      phase: { at: "pressed", reply: ok({ data: { invitations: [{ id: "i1" }, { id: "i2" }] } }) },
    });
    expect(v.badge).toEqual({ tone: "success", text: "送りました" });
    expect(v.sent).toBe("2 人に招待のメールを送りました。招待中は Kaname の人の並びで見られます");
    expect(v.acts).toEqual([{ ...OPEN, path: "/members" }]);
  });
});
