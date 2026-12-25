// K-1599「ページを足した直後、木の親フォルダが開かない事がある」の単体の試験（node）。
//   起きていたこと：足した直後は、読み直す前の木（新しいページをまだ含まない）で移った先が描かれる事がある。
//   「初めから開くフォルダ」はページごとに 1 回だけ試していたので、そこで空振りすると、後から新しい木が届いても親が開かなかった。
//   直し：木に在る・無いを分け（findOpenPath）、無い間は印を付けずに次の木でもう一度試す（seedOpenFolders）。
//   行 ID は 11_tickets/K-1599.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { findOpenPath, openPathOf, seedOpenFolders, type shapeTree } from "../features/F9/knowledge/shape";

type TreeIn = Parameters<typeof shapeTree>[0];
type NodeIn = TreeIn["company_nodes"][number];
const GA = "0193c5a0-0000-7000-8000-00000000e001";
const page = (id: string, title: string): NodeIn => ({ kind: "page", id, title, must: false, mark: null }) as NodeIn;
const folder = (id: string, name: string, children: NodeIn[]): NodeIn =>
  ({ kind: "folder", id, name, children }) as NodeIn;
/** 会社の棚：経理（f1）› 請求（f2）› p1、棚の直下に p2。グループの棚：営業の資料（g1）› p3。自分の棚：メモ（m1）› p4 */
const tree = (extra: { keiri?: NodeIn[]; company?: NodeIn[] } = {}): TreeIn =>
  ({
    company_name: "ENGINE BASE",
    company_nodes: [
      folder("f1", "経理", [folder("f2", "請求", [page("p1", "請求書")]), ...(extra.keiri ?? [])]),
      page("p2", "メール"),
      ...(extra.company ?? []),
    ],
    groups: [
      {
        id: GA,
        name: "営業",
        code: "EG",
        color_key: "teal",
        shared: false,
        nodes: [folder("g1", "営業の資料", [page("p3", "提案書")])],
      },
    ],
    my_nodes: [folder("m1", "メモ", [page("p4", "覚え書き")])],
    can_write: { company: true, group_ids: [GA], me: true },
    admin_counts: { approvals: 0, review: 0 },
    truncated: false,
  }) as TreeIn;
const OLD = tree();
const NEW = tree({ keiri: [page("pn", "お詫びのメールの決まり")] });

describe("K-1599 木に在る・無いを分ける（findOpenPath）", () => {
  it("K1599-UN-001 木に在るページ：親フォルダを棚の直下から全部（会社・グループ・自分のどの棚でも）", () => {
    expect(findOpenPath(OLD, "p1")).toEqual(["f1", "f2"]);
    expect(findOpenPath(OLD, "p3")).toEqual(["g1"]);
    expect(findOpenPath(OLD, "p4")).toEqual(["m1"]);
  });

  it("K1599-UN-002 棚の直下に在るページは空の並び・木に無いページは null（2 つを分ける）", () => {
    expect(findOpenPath(OLD, "p2")).toEqual([]);
    expect(findOpenPath(OLD, "pn")).toBeNull();
    // フォルダの id はページではない（在ると言わない）
    expect(findOpenPath(OLD, "f1")).toBeNull();
  });

  it("K1599-UN-003 前からの openPathOf は変えない：直下も・無いページも・id 無しも空の並び", () => {
    expect(openPathOf(OLD, "p1")).toEqual(["f1", "f2"]);
    expect(openPathOf(OLD, "p2")).toEqual([]);
    expect(openPathOf(OLD, "pn")).toEqual([]);
    expect(openPathOf(OLD, undefined)).toEqual([]);
  });
});

describe("K-1599 初めから開くフォルダの 1 歩（seedOpenFolders）", () => {
  it("K1599-UN-004 木がまだ無い：何も開かず・印も付けない", () => {
    expect(seedOpenFolders(null, undefined, "p1")).toEqual({ seededFor: null, open: [] });
  });

  it("K1599-UN-005 木に在るページ：親を開いて、そのページの印を付ける", () => {
    expect(seedOpenFolders(null, OLD, "p1")).toEqual({ seededFor: "p1", open: ["f1", "f2"] });
  });

  it("K1599-UN-006 足した直後：古い木（新しいページが無い）では印を付けず、次に届いた新しい木でもう一度試して親を開く", () => {
    const first = seedOpenFolders(null, OLD, "pn");
    expect(first).toEqual({ seededFor: null, open: [] });
    const second = seedOpenFolders(first.seededFor, NEW, "pn");
    expect(second).toEqual({ seededFor: "pn", open: ["f1"] });
  });

  it("K1599-UN-007 開き終えたページ：その後に木が届き直しても開き直さない（人が閉じた物を戻さない）", () => {
    const done = seedOpenFolders(null, NEW, "pn");
    expect(seedOpenFolders(done.seededFor, NEW, "pn")).toEqual({ seededFor: "pn", open: [] });
    expect(seedOpenFolders(done.seededFor, tree({ keiri: [page("pn", "題を直した")] }), "pn")).toEqual({
      seededFor: "pn",
      open: [],
    });
  });

  it("K1599-UN-008 棚の直下のページ：開く物は無いが印は付ける（在ると分かったので、もう試さない）", () => {
    expect(seedOpenFolders(null, OLD, "p2")).toEqual({ seededFor: "p2", open: [] });
  });

  it("K1599-UN-009 ページを開いていない（/knowledge）：開く物は無く、空の印を付ける。そこからページを開けば、そのページで試す", () => {
    const top = seedOpenFolders(null, OLD, undefined);
    expect(top).toEqual({ seededFor: "", open: [] });
    expect(seedOpenFolders(top.seededFor, OLD, undefined)).toEqual({ seededFor: "", open: [] });
    expect(seedOpenFolders(top.seededFor, OLD, "p3")).toEqual({ seededFor: "p3", open: ["g1"] });
  });

  it("K1599-UN-010 ずっと木に無いページ（見られない・消えた）：何度木が届いても何も開かず・印も付けない", () => {
    const a = seedOpenFolders(null, OLD, "gone");
    const b = seedOpenFolders(a.seededFor, NEW, "gone");
    expect(a).toEqual({ seededFor: null, open: [] });
    expect(b).toEqual({ seededFor: null, open: [] });
  });

  it("K1599-UN-011 別のページの印が残っている：いまのページが木に無ければ前の印のまま・在れば親を開いて印を替える", () => {
    expect(seedOpenFolders("p1", OLD, "pn")).toEqual({ seededFor: "p1", open: [] });
    expect(seedOpenFolders("p1", NEW, "pn")).toEqual({ seededFor: "pn", open: ["f1"] });
  });

  it("K1599-UN-012 渡した木を書き替えない（不変）", () => {
    const before = JSON.stringify(NEW);
    seedOpenFolders(null, NEW, "pn");
    findOpenPath(NEW, "p1");
    expect(JSON.stringify(NEW)).toBe(before);
  });
});
