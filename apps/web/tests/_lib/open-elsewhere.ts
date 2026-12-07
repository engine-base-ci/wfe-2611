// 別のタブ・別の窓で開く押し（⌘／Ctrl＋クリック・中ボタン・Shift＋クリック）を、本物のタブを開かせずに確かめる道具（K-1544・PM の決め P64 案 A）。
//   前の形は context.waitForEvent("page") で本物の別のタブを待った。別のタブはブラウザの中で立ち上がり、page の知らせが来ない・
//   文書 200 の後に load が来ない・about:blank のまま 15 秒、で揺れた（K1471-UI-016・K1412-UI-003・K1411-UI-025・段の CI 47709150525 ほか）。
//   製品がすることは「その押しを止めず、ブラウザの既定の動き（a の href を別のタブで開く）に任せる」だけなので、それを頁の中で見る：
//   ① 押す直前に holdOpenElsewhere(page) で、窓（window）の泡立ちの最後に聞き手を置く（製品の聞き手（document の capture・React の根）は先に走る）
//   ② 別のタブで開く押し（中ボタン、または左ボタンで Ctrl・Meta・Shift のどれか）が窓まで届いたら、その時の defaultPrevented・a の href を記録し、
//      記録の後で preventDefault して、本物のタブ・窓を作らせない。ふつうの左押し（修飾キー無し）は受けない（記録もせず止めもしない）
//   ③ window.open は呼ばれた URL を記録して null を返す（製品が自分で窓を開いたら数で分かる・本物の窓は作らない）
//   ④ expectLeftToBrowser(path) が、押しが 1 回だけ届いた・止めていない・a の href の道が path・window.open が 0 回・
//      context の頁が増えていない・今の頁の URL が押す前と同じ、を確かめる
//   限り：製品が押しの泡立ちを止める（stopPropagation）と記録が届かず ④ が赤になる（その時は止めていなくても本物のタブが開き得る・赤のまま直す）。
//   製品の動き（別のタブで開く）は替えない。確かめ方だけ。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page } from "@playwright/test";

/** 窓まで届いた、別のタブで開く押し 1 回の記録 */
export type OpenPress = {
  type: string;
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  /** 窓の泡立ちの最後の時点で、製品が止めていたか */
  defaultPrevented: boolean;
  /** 押した物の一番近い a の href の字（a が無ければ null） */
  href: string | null;
  /** その a の行き先の道（pathname）。読めなければ null */
  path: string | null;
};
type Store = { presses: OpenPress[]; opens: string[] };
export type OpenElsewhere = {
  /** 窓まで届いた押しの記録と、window.open に渡された URL */
  read(): Promise<Store>;
  /** 押しをブラウザの既定の動きに任せた（止めていない・a の href の道が path・窓も別のタブも開いていない・URL は押す前のまま）ことを確かめる */
  expectLeftToBrowser(path: string, opts?: { message?: string; timeout?: number }): Promise<OpenPress>;
};

export const OPEN_ELSEWHERE_KEY = "__kOpenElsewhere";

/** 押す直前（頁が読み込みを終え、製品の聞き手が付いた後）に呼ぶ。同じ頁で 2 回呼んでも聞き手は 1 つ */
export async function holdOpenElsewhere(page: Page): Promise<OpenElsewhere> {
  const before = page.url();
  const pagesBefore = page.context().pages().length;
  let opened = 0;
  page.context().on("page", () => {
    opened += 1;
  });
  await page.evaluate((key) => {
    const w = window as unknown as Record<string, unknown>;
    if (w[key]) return;
    const store: Store = { presses: [], opens: [] };
    w[key] = store;
    const onPress = (e: MouseEvent) => {
      const elsewhere = e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey));
      if (!elsewhere) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      let path: string | null = null;
      if (a) {
        try {
          path = new URL(a.href, window.location.href).pathname;
        } catch {
          path = null;
        }
      }
      store.presses.push({
        type: e.type,
        button: e.button,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        defaultPrevented: e.defaultPrevented,
        href: a ? a.getAttribute("href") : null,
        path,
      });
      e.preventDefault();
    };
    window.addEventListener("click", onPress);
    window.addEventListener("auxclick", onPress);
    window.open = ((url?: string | URL) => {
      store.opens.push(url === undefined ? "" : String(url));
      return null;
    }) as typeof window.open;
  }, OPEN_ELSEWHERE_KEY);
  const read = async (): Promise<Store> =>
    page.evaluate((key) => {
      const s = (window as unknown as Record<string, Store | undefined>)[key];
      return s ? { presses: [...s.presses], opens: [...s.opens] } : { presses: [], opens: [] };
    }, OPEN_ELSEWHERE_KEY);
  return {
    read,
    async expectLeftToBrowser(path, opts = {}) {
      const tag = opts.message ? `${opts.message}：` : "";
      await expect
        .poll(async () => (await read()).presses.length, {
          message: `${tag}別のタブで開く押しが窓まで 1 回届く（製品が泡立ちを止めていない）`,
          timeout: opts.timeout,
        })
        .toBe(1);
      const s = await read();
      const press = s.presses[0];
      if (!press) throw new Error(`${tag}別のタブで開く押しの記録が無い`);
      expect(press.defaultPrevented, `${tag}製品は押しを止めず、ブラウザの既定の動き（別のタブで開く）に任せる`).toBe(
        false,
      );
      expect(press.path, `${tag}押した a の href の道`).toBe(path);
      expect(s.opens, `${tag}window.open で窓を開かない`).toEqual([]);
      expect(opened, `${tag}本物の別のタブ・窓は開かない`).toBe(0);
      expect(page.context().pages(), `${tag}頁の数は押す前のまま`).toHaveLength(pagesBefore);
      expect(page.url(), `${tag}今の頁の URL は変わらない`).toBe(before);
      return press;
    },
  };
}
