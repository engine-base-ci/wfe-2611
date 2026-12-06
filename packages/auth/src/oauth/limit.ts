// K-1514 OAuth の口の上限（関数の実体ごとの数え・決まった窓）。表は 10,000 鍵を超えたら古い窓の鍵から捨てる（G-16）
export interface WindowLimiter {
  take(key: string): boolean;
  size(): number;
}

const MAX_KEYS = 10_000;

export function createWindowLimiter(max: number, windowMs: number, now: () => number = Date.now): WindowLimiter {
  // 鍵 → 窓の始まりと数。Map は入れた順を保つので、先頭が一番古い窓
  const hits = new Map<string, { start: number; n: number }>();
  return {
    take(key) {
      const t = now();
      const cur = hits.get(key);
      if (cur && t - cur.start < windowMs) {
        if (cur.n >= max) return false;
        hits.set(key, { start: cur.start, n: cur.n + 1 });
        return true;
      }
      hits.delete(key);
      hits.set(key, { start: t, n: 1 });
      while (hits.size > MAX_KEYS) {
        const oldest = hits.keys().next().value;
        if (oldest === undefined) break;
        hits.delete(oldest);
      }
      return true;
    },
    size: () => hits.size,
  };
}
