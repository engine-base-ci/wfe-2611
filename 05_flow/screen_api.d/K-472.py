# K-472 チケットの一覧（listTickets・GET /api/v1/tickets）の絞り込みの受け皿
#   本体 05_flow/screen_api.py にあった listTickets の 3 行（QUERIES・META・LIST_DETAILS）をここへ移した（同じ鍵を 2 つの断片が持てないので、前からの行を直す葉はこの葉だけ）。
#   この断片の行を K-473（QUERIES・LIST_DETAILS の sort・QUERY_RANGES の行）・K-474（META と meta）が直す。
#   絞り込みの欄は apps/api/src/features/F4/ticket-list/query.ts の FILTERS（K-472：kind_id・stage_id・assignee_id・done／K-473：due_from・due_to・start_from・start_to・overdue・fire・parent・fields・due・delegated・approving と並び sort／K-1494：milestone_id／K-1429：priority／K-1592：ids／K-1596：cf・cf_fields〈custom-fields.ts〉／K-1675：tree〈tree.ts〉／K-1678：gantt〈gantt.ts〉／K-1679：days_from〈days.ts〉）。*_id は契約で uuid（入口が uuid でない値を口の前に断る）
QUERIES = {
    "listTickets": ["view", "q", "scope_id", "kind_id", "stage_id", "assignee_id", "kind_ids", "assignee_ids", "done",
                    "due", "delegated", "approving", "due_from", "due_to", "start_from", "start_to", "overdue", "fire", "parent", "fields", "milestone_id", "priority", "ids", "cf", "cf_fields", "tree", "gantt", "days_from"],
}
META = {
    "listTickets": {
        "next_cursor": {"type": "string", "nullable": True},   # 次の分の鍵（keyset・最後の分は null）。総数は返さない（D-144.3・K-92）
        # 数の札（K-474・D-128.111）：自分に関わるもの（view=mine）の 1 回目（cursor なし）の答えだけに付く。完了は数えない・「渡されたもの」は数えない（D-148.13）
        "counts": {"type": "object", "properties": {"overdue": {"type": "integer"}, "today": {"type": "integer"}, "assigned": {"type": "integer"}, "ai": {"type": "integer"}, "approve": {"type": "integer"}}},
        # 木の並び（K-1675）：tree=true の答えだけに付く。total は絞り込みに合う全部の件数・context_total は絞り込みの外の親の件数（まだ返していない分も）。付けない一覧は総数を返さないまま（D-144.3）
        "tree": {"type": "object", "properties": {"total": {"type": "integer"}, "context_total": {"type": "integer"}}},
        # ガントの期間（K-1678）：gantt=true の答えだけに付く。絞り込みに合う期限のある行の全部の、一番早い開始〜一番遅い期限（まだ返していない分も・絞り込みの外の親は入れない・0 件は null）。gantt=true の tree はガントに出る行の件数
        "period": {"type": "object", "nullable": True, "properties": {"from": {"type": "string", "format": "date"}, "to": {"type": "string", "format": "date"}}},
        # 日ごとの件数（K-1679）：days_from を付けた読みだけに付く。1 件も無い日は入らない・見える行だけを数える
        "days": {"type": "array", "items": {"type": "object", "properties": {"due_on": {"type": "string", "format": "date"}, "count": {"type": "integer"}}}},
    },
}
LIST_DETAILS = {
    "listTickets": {"limit_max": 100, "desc": "取得（tickets）— チケットの一覧を見る（自分に関わるもの・すべて・グループ・題名か番号・担当者・段・種別・取引先・完了・期限と開始の範囲・期限切れ・炎・親・期限なし・AI に任せている・自分が承認で絞る・並べる・見せる欄を足す・id を並べて引く〈ids＝uuid をコンマでつないで 100 個まで〉・追加項目で絞る・追加項目の値を足す・親の下に子を並べた木の順で返す〈tree＝true〉・ガントの行を棒の範囲と期間つきで返す〈gantt＝true〉・日ごとの先の2件と件数を引く〈days_from＝最初の日・件数はmeta.days〉・期限切れの印）", "meta": "{ next_cursor, counts?, tree?, period?, days? }"},
}
# 問い合わせの値域を契約に書く（K-468 の仕組み・口が 422 にするのは契約に書ける形に合わない値だけ）
#   view：mine か all。done：true か false。q：送られたままの文字で 100 文字まで（query.ts の Q_MAX）。
#   K-473：日付 4 欄は format: date（暦に実在する日）＋年 0000 を外す pattern・overdue／fire／delegated／approving は true か false・due は none・
#   parent は none か any か uuid（anyOf の中の format: uuid・統合の枝で手書きの正規表現をやめた）・sort は 5 つの enum（一覧の共通の enum を置き換える・due_on_desc は K-1592）・fields は 5 つの名前を空白なしでコンマでつないだ形。
#   cursor の pattern（base64url の 1〜200 字）は作り手が KEY_CURSOR_OPS から書く
QUERY_RANGES = {
    "listTickets": {
        "view": {"enum": ["mine", "all"]},
        "done": {"enum": ["true", "false"]},
        "q": {"maxLength": 100},
        "due_from": {"format": "date", "pattern": "^(?!0000-)[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
        "due_to": {"format": "date", "pattern": "^(?!0000-)[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
        "start_from": {"format": "date", "pattern": "^(?!0000-)[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
        "start_to": {"format": "date", "pattern": "^(?!0000-)[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
        "overdue": {"enum": ["true", "false"]},
        "fire": {"enum": ["true", "false"]},
        "delegated": {"enum": ["true", "false"]},
        "approving": {"enum": ["true", "false"]},
        "due": {"enum": ["none"]},
        "parent": {"anyOf": [{"enum": ["none", "any"]}, {"format": "uuid"}]},   # uuid は手で書かず format: uuid（K-144 の SHAPE_019・口は query.ts で isUuid）
        "sort": {"enum": ["due_on", "due_on_desc", "start_on", "updated_at", "created_at"]},
        "fields": {"pattern": "^(?:start_on|priority|estimate_minutes|actual_minutes|scope)(?:,(?:start_on|priority|estimate_minutes|actual_minutes|scope))*$"},
        "priority": {"pattern": "^[a-z0-9-]{1,40}(?:,[a-z0-9-]{1,40}){0,7}$"},   # K-1429：会社の優先度の key をコンマで 8 つまで（在るかは口が見ない・無い key は 0 件）
        "ids": {"maxItems": 100},   # K-1592：チケットの id（uuid の並び・*_ids と同じ形）を 100 個まで。問い合わせではコンマでつなぐ。要素の形は入口（op.ts の uuidParamIssues）、数と重なりは口（query.ts の idsFilter）が見る
        "tree": {"enum": ["true", "false"]},   # K-1675：true で木の並び（行と meta に tree が付く）。false と空は付けないのと同じ
        "gantt": {"enum": ["true", "false"]},   # K-1678：true でガントの行（行に tree と span、meta に tree と period が付く）。並びは決まっていて、sort と tree は一緒に付けても見ない（断らない）。false と空は付けないのと同じ
        "cf": {"maxLength": 2663},   # K-1596：追加項目の絞り込み `<項目の id>:<選択肢の id>[:…]` をコンマで（項目 8 つ × 選択肢 8 つ＝(36＋8×37)×8＋コンマ 7）。形・数は口（custom-fields.ts）が見る
        "days_from": {"format": "date", "pattern": "^(?!0000-)[0-9]{4}-[0-9]{2}-[0-9]{2}$"},   # K-1679：日ごとの読みの最初の日（ほかの日付の欄と同じ形）
        "cf_fields": {"maxLength": 739},   # K-1596：行に値を付ける追加項目の id（uuid）をコンマで 20 個まで（36 字 × 20 ＋ コンマ 19）。要素の形と数は口（custom-fields.ts の cfFieldsFilter）が見る
    },
}
# 続きの鍵が形には合うが今の状態では読めないとき 409・E-LST-001（欄なし）。画面は鍵なしで最初から読み直す（汎用の 401・403・422・429 は作り手が足す）
ERRORS_4XX = {
    "listTickets": [
        {"status": 409, "code": "CONFLICT", "body": {"error": "conflict", "code": "E-LST-001"}, "errors": ["E-LST-001"],
         "trigger": "続きの鍵が形（base64url の 1〜200 字）には合うが、今の状態では読めない（JSON でない・中身が合わない・古い形・別の view や並びの鍵・木の並び〈tree=true〉・ガントの行〈gantt=true〉・平らな一覧の鍵の取り違え・日ごとの読み days_from に付けた鍵）",
         "ears_form": "UNWANTED: IF 続きの鍵が形に合うのに今の状態では読めないなら、Kaname は 409 と E-LST-001 を返し、最初から読み直すよう促す"},
    ],
}
