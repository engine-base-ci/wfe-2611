// 一時の調べ（台の回だけ・入れない）
export function kdbg(o: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __kdbg?: unknown[] };
  const a = (w.__kdbg ??= []);
  a.push({ ms: Math.round(performance.now()), ...o });
  if (a.length > 80) a.splice(0, a.length - 80);
  document.body?.setAttribute("data-kdbg", JSON.stringify(a).slice(-6000));
}
export function stack(): string {
  return (new Error().stack ?? "").split("\n").slice(2, 7).join(" | ").slice(0, 400);
}
