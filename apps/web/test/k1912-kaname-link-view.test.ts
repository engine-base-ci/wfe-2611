// K-1912「AI の答えの中の、まだ無い画面へのリンクは、押せない普通の文字で出す」
//   2026-12-26 決める人：行き先の無い画面は v2 で作る。それまではカードも「準備中」の字も出さない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { kanameLinkView } from "../components/ai/kaname-link-view";

describe("K-1912 AI の答えの中の Kaname へのリンクの出し方", () => {
  it("K1912-UT-001 行き先の画面がもうある（/tickets/:id）：押せるリンク", () => {
    expect(kanameLinkView("/tickets/abc")).toBe("link");
  });
  it("K1912-UT-002 行き先の画面がまだ無い（/tasks・/ai/memory?id=…）：普通の文字", () => {
    expect(kanameLinkView("/tasks")).toBe("text");
    expect(kanameLinkView("/ai/memory?id=m1")).toBe("text");
  });
  it("K1912-UT-003 画面が作られたら、同じ道がリンクに変わる（作った道の一覧だけで決まる）", () => {
    expect(kanameLinkView("/tasks", (r) => r === "/tasks")).toBe("link");
    expect(kanameLinkView("/tickets/abc", () => false)).toBe("text");
  });
});
