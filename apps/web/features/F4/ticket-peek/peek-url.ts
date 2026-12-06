// チケットの 3 段の窓の URL の決め（K-1411・D-128.185・純粋な関数）。
//   ① 右の窓は今の問い合わせに open=<番号>、② 中央の窓は peek=center を足す。閉じるときは open と peek だけを外し、
//   ほかの問い合わせ（見え方・グループ・絞り・並び）は字も並びも残す。返すのは道と問い合わせ（history に渡す形）

const ORIGIN = "http://k.invalid";

/** 道と問い合わせ（と #）だけにする。問い合わせが空なら ? を付けない */
function pathOf(u: URL): string {
  const q = u.searchParams.toString();
  return `${u.pathname}${q ? `?${q}` : ""}${u.hash}`;
}

/** 問い合わせに open=<番号> を置き（あれば替え）、peek を消す（① から始める） */
export function openUrl(href: string, number: string): string {
  const u = new URL(href, ORIGIN);
  u.searchParams.set("open", number);
  u.searchParams.delete("peek");
  return pathOf(u);
}

/** open があれば peek=center を置く（② へ）。無ければそのまま */
export function centerUrl(href: string): string {
  const u = new URL(href, ORIGIN);
  if (!u.searchParams.get("open")) return pathOf(u);
  u.searchParams.set("peek", "center");
  return pathOf(u);
}

/** open と peek だけを消す（閉じる） */
export function closedUrl(href: string): string {
  const u = new URL(href, ORIGIN);
  u.searchParams.delete("open");
  u.searchParams.delete("peek");
  return pathOf(u);
}

/** 窓の置き場：open が無い・空なら null、peek が center なら center、ほかは side */
export function placeOf(params: URLSearchParams): "side" | "center" | null {
  if (!params.get("open")) return null;
  return params.get("peek") === "center" ? "center" : "side";
}
