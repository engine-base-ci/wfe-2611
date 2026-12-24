// チケットの探し方（K-468・K-1610・D-151.8・D-128.157・D-128.158・D-193.1）：番号・題名の一部・本文の一部で当たる。
//   本文は ticket_sections の鍵 body の text（行の守り ticket_sections_ticket_read の上で読む）。本文は空白と改行を 1 つの空白にそろえてから比べる。
//   見える範囲は行の守り（tickets_read）の上で読み、口の文でも消したもの（deleted_at）と他の人の下書きを外す（2 重）。
//   並び：番号の一致 → 題名の一致 → 本文だけの一致、その中は更新の新しい順 → id の小さい順。上位 limit 件は SQL の limit で切る。select は 1 本。
//   本文だけで当たった物の snippet は「番号・段の名前」の次の行に、一致した所の前後 30 字の抜き書き（切った側に「…」）。題名か番号で当たった物は今までどおり「番号・段の名前」だけ。
//   抜き書きは SQL の中で作る（本文の全文を口へ持ってこない）。ログに題名・本文・q を出さない
//   K-1614（D-193.4・D-098.3）：検索語のベクトルが在る時は、言葉で当たった物の後ろに、意味が近い物（ベクトルの近さだけで当たった物）を近い順に置く。
//   並びは 番号 → 題名の一致 → 本文の一致 → 意味が近い物。言葉で当たった物と重なる物は言葉の組に 1 回だけ出す（意味の組には出さない）。
//   ベクトルの枠（vector.ts の VECTOR_SLOTS）：言葉の一致で件数が埋まっていても、意味が近い物に枠の数だけ取っておく
//   （その分、言葉の一致の下の方が出ない）。意味が近い物が枠より少なければ、空いた所は言葉の一致が使う。合わせて limit 件まで。
//   意味が近い物の snippet は「番号・段の名前」だけ
import type { SearchHit, Searcher } from "./kinds.js";
import { nearTickets, vectorRoom } from "./vector.js";

/** 抜き書きの前後の字の数（D-193.1） */
export const EXCERPT_SIDE = 30;

// $1 LIKE の形・$2 番号・$3 件数・$4 そろえた探す言葉（抜き書きの位置を探す）・$5 前後の字の数
const SQL = `
with hit as (
  select t.id, t.number, t.title, t.updated_at, s.name as stage_name,
         lower(t.number) = $2::text as by_number,
         lower(normalize(t.title, NFKC)) like $1::text escape '\\' as by_title,
         btrim(regexp_replace(normalize(coalesce(b.body->>'text', ''), NFKC), '\\s+', ' ', 'g')) as body_flat
    from tickets t
    join ticket_stages s on s.id = t.stage_id
    left join ticket_sections b
      on b.ticket_id = t.id and b.section_key = 'body' and b.deleted_at is null
   where t.tenant_id = app.tenant_id()
     and t.deleted_at is null
     and app.ticket_draft_ok(t.draft_import_id, app.user_id())
), ranked as (
  select h.*, strpos(lower(h.body_flat), $4::text) as at
    from hit h
   where h.by_number or h.by_title or lower(h.body_flat) like $1::text escape '\\'
)
select r.id, r.number, r.title, r.stage_name,
       case when r.by_number or r.by_title or r.at = 0 then null
            else (case when r.at > $5::int + 1 then '…' else '' end)
                 || substr(r.body_flat, greatest(r.at - $5::int, 1), least(r.at - 1, $5::int) + char_length($4::text) + $5::int)
                 || (case when char_length(r.body_flat) - (r.at - 1 + char_length($4::text)) > $5::int then '…' else '' end)
       end as excerpt
  from ranked r
 order by r.by_number desc, r.by_title desc, r.updated_at desc, r.id asc
 limit $3`;

interface Row {
  id: string;
  number: string;
  title: string;
  stage_name: string;
  excerpt: string | null;
}

const hitOf = (r: Omit<Row, "excerpt"> & { excerpt?: string | null }): SearchHit => {
  const head = `${r.number}・${r.stage_name}`;
  return {
    kind: "ticket",
    id: r.id,
    title: r.title,
    snippet: r.excerpt ? `${head}\n${r.excerpt}` : head,
    url: `/tickets/${r.id}`,
  };
};

export const searchTickets: Searcher = async (cl, input) => {
  const rows = (await cl.query<Row>(SQL, [input.titleLike, input.number, input.limit, input.q, EXCERPT_SIDE])).rows;
  const words = rows.map(hitOf);
  const room = input.vector ? vectorRoom(input.limit, words.length) : 0;
  if (!input.vector || room < 1) return words;
  const near = await nearTickets(cl, input.vector, { exclude: words.map((h) => h.id), limit: room });
  return [...words.slice(0, input.limit - near.length), ...near.map(hitOf)];
};
