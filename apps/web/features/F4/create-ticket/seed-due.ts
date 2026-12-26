// 道の印（?due=）の期限（K-1961・カレンダーの日の小窓から作る面を開く）

/** YYYY-MM-DD の形で、暦に在る日で、今日（日本時間）以降のときだけ受ける（2 つ以上・形が違う・過ぎた日は捨てる） */
export const seedDue = (values: readonly string[], today: string): string | undefined => {
  const v = values.length === 1 ? values[0]! : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return undefined;
  return v >= today ? v : undefined;
};
