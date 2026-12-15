"""決めがあるのに、設定が無いと黙って前の形に倒れる所を止める唯一の表（2026-12-04 代表の強い指摘・R-004 の範囲の回が Kaname で素通りした）。

前は「設定があれば流す・無ければ何もしない」で、決めた検査が黙って外れた（段の CI が全部だけ・重さを見ない・切る段の重い検査を流さない）。
表の設定は、書いてあれば使い、無ければ止める。持たないと決めたなら rules_off に {<id>: "answer=<決める人の答えの番号> <訳>"}（番号は答えの記録に在る物）。

  使う所（need）    その設定を使う所が need(c, <id>) を呼ぶ：書いてあれば True・答えつきで外していれば False・どちらも無ければ止める
  setup.py check    problems：無い設定と、答えの番号の無い外しを赤（start は setup.py check が全部 OK の記録が無いと始まらない・R-007）
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import re

from common import FlowError

# id → (設定の道, 決め)
DECIDED = {
    "R-016": ("weight", "1 本が触る重い組は weight.max まで（weight.groups・max）"),
    "R-032": ("ci.record_parts", "欠けた記録で葉を戻さない（記録に必ず在る部分）"),
    "R-039": ("cut.scope_cmd", "運ぶ物から出した範囲が頭の欄に在る（切る段）"),
    "R-040": ("cut.prior_tests_cmd", "changes: を使う前からの試験を 1 件ずつ替える／替えない（切る段）"),
    "R-041": ("cut.smoke", "新しい試験を本物の DB で 1 回流し、準備の赤を止める（切る段）"),
    "R-228": ("cut.owned_fields", "版の中で口・試験・部品・トークンの持ち主は 1 本（頭の欄の名前）"),
    "R-229": ("cut.integration_check", "版の全部の葉を合わせた下書きの木でプロジェクトの作り手と照らしを流す（生成の名前・正本の値）"),
    "R-259": ("mock.globs", "下絵は画面ごとに 1 つの置き場・前の版の外枠と印の部品を使う・見せる頁は台で描いた写しだけ（mock.globs・index・frame・mark・brand）"),
    "R-250": ("local_heavy", "手元（PM の台）で重い確かめを流さない：重い命令の形（正規表現）の並び"),
    "R-268": ("bundle.ci_fields", "束の CI の入力（workflow_call の入力・{bundle} {tickets} {rows} {base} を埋める・{tickets} か {rows} は必ず）。無ければ束を入れない"),
    "R-269": ("bundle.full_fields", "版の全部の CI の入力（{version} {tickets} {rows} {base} を埋める）。無ければ版を締めない"),
    "R-336": ("tickets.template_from", "チケットの型を当て始める版（その版とその後のチケットに型の検査）。一度入れたら消せない・後ろにずらせない（tf-gate ⑧ が gate.json の履歴で見る）"),
    "R-235": ("cut.test_shape_checks", "切る段で書いた試験にプロジェクトの試験の形の検査を流す（段の CI で初めて赤にしない）"),
}
ANSWER = re.compile(r"\b([0-9a-f]{12})\b")


def value(cfg: dict, path: str):
    v = cfg
    for k in path.split("."):
        v = v.get(k) if isinstance(v, dict) else None
    return v


def _off(cfg: dict, rid: str) -> str | None:
    v = cfg.get("rules_off") or {}
    return str(v[rid]) if isinstance(v, dict) and rid in v else None


def say(rid: str) -> str:
    path, what = DECIDED[rid]
    return (f"設定 {path} が無い（決め：{what}・{rid}）。黙って前の形に倒さない：設定に書くか、持たないと決めたなら " f"rules_off に {{{rid}: \"answer=<決める人の答えの番号> <訳>\"}}")


ALSO = {"R-250": ("local_heavy_presets",)}   # こちらに書いてあっても「持つ」（既定の表だけを選んだ形）
NO_OFF = {"R-268", "R-269"}                   # 外せない（束の道はこれだけ。持たない形は無い）


def given(cfg: dict, rid: str) -> bool:
    if rid in ALSO and any(value(cfg, x) for x in ALSO[rid]):
        return True
    return value(cfg, DECIDED[rid][0]) not in (None, "", [], {})


def need(c, rid: str) -> bool:
    """設定を使う所が呼ぶ。書いてあれば True・外していれば False・どちらも無ければ FlowError"""
    if given(c.cfg, rid):
        return True
    if _off(c.cfg, rid) is not None and rid not in NO_OFF:
        return False
    raise FlowError(say(rid))


def problems(c) -> list[str]:
    """setup.py check：無い設定・答えの番号の無い外し"""
    import fixflow  # noqa: PLC0415
    known = None
    out = []
    for rid, (path, _what) in DECIDED.items():
        if given(c.cfg, rid):
            continue
        why = _off(c.cfg, rid)
        if why is None or rid in NO_OFF:
            out.append(say(rid))
            continue
        ids = ANSWER.findall(why)
        known = known if known is not None else fixflow.answer_ids(c, None)
        if not ids or not all(i in known for i in ids):
            out.append(f"rules_off の {rid}（{path} を持たない）に、答えの記録に在る決める人の答えの番号が無い：{why[:60]}")
    return out
