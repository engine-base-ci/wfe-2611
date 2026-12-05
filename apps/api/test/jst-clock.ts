// K-1364：試験の「日本の暦の今日」を、1 つの試験の中では 1 つに決める時計。
//   前は日付だけの道具（jst・day・jstDay）が呼ぶたびに Date.now() を読み、試験の途中で日本の 0 時をまたぐと、
//   前の文で作った日（day(30)）と後の文で比べる日（day(30)）が 1 日ずれて落ちた（ticket-item-restore.test.ts の 28 の文）。
//   ここでは試験ごと（vitest の beforeEach）に今の時刻を 1 回だけ読み、その試験の中の日付は全部そこから数える。
//   vitest はファイルごとに部品を読み直す（isolate）ので、この beforeEach はこの時計を読むファイルごとに付く。
//   beforeAll の中で呼ぶと、そのファイルで直前に始まった試験の時刻（最初の describe ではファイルを読んだ時刻）から数える。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { beforeEach } from "vitest";

const JST_MS = 9 * 3600_000;
const DAY_MS = 86_400_000;

let base = Date.now();
beforeEach(() => {
  base = Date.now();
});

/** この試験の基の時刻（試験の始まりに読んだ Date.now()・ミリ秒） */
export const clockNow = (): number => base;

/** 日本の暦の日（YYYY-MM-DD）。基の時刻から offsetDays だけずらす。同じ試験の中では何回呼んでも同じ日を返す */
export const jstDay = (offsetDays = 0): string =>
  new Date(base + JST_MS + offsetDays * DAY_MS).toISOString().slice(0, 10);
