#!/usr/bin/env python3
"""gen_rls.py — 07_functional/entities.json の access_control_policies から RLS の SQL を機械生成する（手で書かない＝仕様と実装のずれを作らない）。
使い方: python3 scripts/ci/gen_rls.py --tables tenants scopes ... -o packages/db/policies/0002_access_control.sql
 role: member → app.member_ok()（app.role='member' の会社の人・取引先の人は除く。権限の差は predicate の has_permission が持つ）／ ops → app.role() = 'ops'／ client → app.client_ok()（取引先の人）／ authenticated → 誰でも（ログイン済み）
 operation 'insert,update,delete' → INSERT(WITH CHECK)・UPDATE(USING+WITH CHECK)・DELETE(USING) の 3 本。select → SELECT(USING)
 読む守り（for select）だけ：行の欄を引数に取らず、表を読む関数（READ_ONCE）は (select …) で包み、1 つの文で 1 回だけ計算させる（K-1674）。意味は同じ。書く守りは包まない
 --tables all → entities.json の全部の表。--only-read-once → 包みで字が変わる読む守りだけを出す（ほかの守り・表の設定には触らない）。--check → 書かずに、-o の今の中身と違えば 1"""
import argparse, json, re, sys

# 行に依らない・表を読むので重い関数。どれも stable（1 つの文の中では答えが変わらない）。
# app.tenant_id()・app.user_id()・current_setting() は設定を読むだけで軽く、包んでも 2,000 行で 1〜3 ミリ秒しか変わらないので包まない（K-1674 で測った）。
READ_ONCE = ("app.member_ok", "app.client_ok", "app.my_client", "app.my_guest_group", "visible_scopes", "has_permission")
_CALL = re.compile(r"(?<![\w.])(" + "|".join(re.escape(f) for f in READ_ONCE) + r")\(")
_NO_ROW_ARG = re.compile(r"(?:app\.user_id\(\)|app\.tenant_id\(\)|'[^']*'|NULL)(?:::\w+)?", re.I)   # 引数に置いてよい物。ほか（表の欄など）が 1 つでもあれば包まない


def read_once(pred):
    """行に依らない関数の呼び出しを (select …) で包む。= ANY(配列の関数) は、副問い合わせの ANY と読まれないように ::uuid[] を付ける。"""
    if pred.endswith("AND (false)"): return pred   # 誰にも見せない表（ログインの部品の側 kaname_auth に在り public に無い）。計算されないので包まない
    out, pos = [], 0
    for m in _CALL.finditer(pred):
        depth, end = 1, m.end()
        while depth:
            depth += {"(": 1, ")": -1}.get(pred[end], 0); end += 1
        args = pred[m.end():end - 1].strip()
        if args and not all(_NO_ROW_ARG.fullmatch(x.strip()) for x in args.split(",")): continue
        cast = "::uuid[]" if m.group(1) == "visible_scopes" else ""
        out += [pred[pos:m.start()], f"(select {pred[m.start():end]}){cast}"]; pos = end
    return "".join(out) + pred[pos:]


ap = argparse.ArgumentParser(); ap.add_argument("--entities", default="07_functional/entities.json"); ap.add_argument("--tables", nargs="+", required=True); ap.add_argument("-o", required=True); ap.add_argument("--app-role", default="kaname_app"); ap.add_argument("--grant-table", default="support_access_grants", help="運営への許可の表（policy から直接引くと再帰するので関数に寄せる）"); ap.add_argument("--grant-fn", default="app.ops_grant_ok"); ap.add_argument("--member-fn", default="app.member_ok"); ap.add_argument("--tenant-fn", default="app.tenant_id()"); ap.add_argument("--user-fn", default="app.user_id()"); ap.add_argument("--only-read-once", action="store_true"); ap.add_argument("--check", action="store_true"); a = ap.parse_args()
EN = json.load(open(a.entities, encoding="utf-8")); EN = EN.get("entities") or EN["items"]; by = {e["table_name"]: e for e in EN}
tables = list(by) if a.tables == ["all"] else a.tables; made = 0
out = ["-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）", ""]
for tb in tables:
    e = by[tb]; before = len(out)
    if not a.only_read_once: out += [f"alter table {tb} enable row level security;", f"alter table {tb} force row level security;"]
    # 今の一覧に無い守りは外す（守りは「どれかが通れば通る」ので、作り方を変えた表に古い守りが残ると黙って穴になる）
    keep = sorted({(f"{p['name']}_{op.strip()}" if len(p["operation"].split(",")) > 1 else p["name"]) for p in e["access_control_policies"] if p["role"] != "system" for op in p["operation"].split(",")})
    arr = ", ".join("'" + k + "'" for k in keep) or "''"
    if not a.only_read_once: out.append(f"do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = '{tb}' and policyname <> all (array[{arr}]::name[]) loop execute format('drop policy %I on {tb}', r.policyname); end loop; end $$;")
    for p in e["access_control_policies"]:
        pred = p["predicate"]; ops = [x.strip() for x in p["operation"].split(",")]
        if p["role"] == "system" and a.only_read_once: continue
        if p["role"] == "system":   # 追記専用：直接の書き込み policy は出さない（＝弾く）。update/delete は権限ごと剥がす
            out.append(f"-- {p['name']}: {p['rationale']}"); out.append(f"revoke update, delete on {tb} from {a.app_role};"); continue
        # 文脈が無いとき（SET LOCAL を飛ばした要求）は '' が入るので、::uuid の直キャストは落ちる → null 安全な関数に寄せる（意味は同じ）
        pred = pred.replace("current_setting('app.tenant_id', true)::uuid", a.tenant_fn).replace("current_setting('app.user_id', true)::uuid", a.user_fn)
        # 役の柵：member の policy は運営（app.role='ops'）には効かせない（運営は grant の policy だけ）。authenticated は app.user_id が入っていること
        if p["role"] == "member": pred = f"{a.member_fn}() AND ({pred})"   # 会社の人：app.user_id がその app.tenant_id のメンバーであること（SET LOCAL を別テナントにしても 0 行・G-02）
        elif p["role"] == "ops":
            # 運営の grant 検査は policy の中で support_access_grants を直接引くと自分の policy に再帰する → security definer の関数に寄せる（意味は entities.json と同じ）
            pred = re.sub(r"current_setting\('app\.role', true\) = 'ops' AND EXISTS \(SELECT 1 FROM " + re.escape(a.grant_table) + r" g WHERE g\.tenant_id = (\w+)\.tenant_id AND g\.expires_at > now\(\) AND g\.revoked_at IS NULL\)", r"app.ops_grant_ok(\1.tenant_id)", pred)
        elif p["role"] == "authenticated": pred = f"coalesce(current_setting('app.user_id', true), '') <> '' AND ({pred})"
        elif p["role"] == "client": pred = f"app.client_ok() AND ({pred})"   # 取引先の人（クライアントの場所）：app.role='client' で、その会社の先方の人として登録されていること（K-6）
        for op in ops:
            if a.only_read_once and (op != "select" or read_once(pred) == pred): continue
            made += 1
            name = f"{p['name']}_{op}" if len(ops) > 1 else p["name"]; out.append(f"drop policy if exists {name} on {tb};")
            if op == "all": out.append(f"create policy {name} on {tb} for all using ({pred}) with check ({pred});")
            elif op == "select": out.append(f"create policy {name} on {tb} for select using ({read_once(pred)});")
            elif op == "insert": out.append(f"create policy {name} on {tb} for insert with check ({pred});")
            elif op == "update": out.append(f"create policy {name} on {tb} for update using ({pred}) with check ({pred});")
            elif op == "delete": out.append(f"create policy {name} on {tb} for delete using ({pred});")
    if len(out) > before: out.append("")
text = "\n".join(out)
if a.check:
    try: now = open(a.o, encoding="utf-8").read()
    except FileNotFoundError: now = ""
    if now != text: sys.exit(f"{a.o} が古い（--check を外して作り直す）")
    print(f"{a.o}: 最新（{made} policies）")
else:
    open(a.o, "w", encoding="utf-8").write(text); print(f"{a.o}: {len(tables)} tables / {made} policies")
