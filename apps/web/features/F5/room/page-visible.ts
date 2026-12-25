// 画面が見えているか（K-1671）：隠れている間（別のタブ・最小化）は見に行かないための道具。
//   サーバー・document の無い所では「見えている」。hidden のときだけ隠れている扱い
type Watch = (f: (hidden: boolean) => void) => () => void;

export const pageHidden = (): boolean => typeof document !== "undefined" && document.visibilityState === "hidden";

/** 見える・隠れるが替わるたびに f を呼ぶ。返り値は見張りを外す関数 */
export const onVisibility: Watch = (f) => {
  if (typeof document === "undefined") return () => undefined;
  const on = () => f(pageHidden());
  document.addEventListener("visibilitychange", on);
  return () => document.removeEventListener("visibilitychange", on);
};
