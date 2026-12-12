#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成器の出力に書く日付を、前の出力から引き継ぐ（R-301）。

流した日で出力が変わると、CI の生成器の確かめ tf-regen が日をまたぐたびに赤になる。
前の出力の created_at（頭か meta の下）を読み、無い時だけ今日にする。
"""
import datetime
import json
import os


def prior_date(path: str) -> str:
    """path の JSON の created_at（頭 → meta の順）。ファイルが無い・日が無いなら今日"""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        for holder in (data, data.get("meta") or {}):
            if isinstance(holder, dict) and holder.get("created_at"):
                return str(holder["created_at"])
    return datetime.date.today().isoformat()
