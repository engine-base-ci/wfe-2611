#!/usr/bin/env python3
"""画面の試験の組の「台の赤」（K-1359）。web_run.py・web_pull.py が使う。

組の中で立てた画面と口が落ちた・立ち上がらなかった・Bridge の組み立てが無いときに、残りの試験を 1 本ずつ赤にせず、
その組を「台の赤」の testcase 1 つ（junit/web-infra-<組>-<段>.xml）で出して止める（試験の赤と見分ける）。

  enabled(env)           見るのは WEB_PROBE が "1" の回だけ（web の組の env に置く）
  targets(env)           見る先：workflow の立ち上げの確かめと同じ 2 つ（画面の /dev/k/showcase・口の /health）
  probe(urls)            届かない住所があれば、その住所と訳の字（届くは答えの番号が 400 未満・curl -sf と同じ）。全部届けば None
  missing_files(gid)     流す前に在るはずの組み立て（段 73 は組み立てた Bridge）。無い道の一覧
  junit_dir()            台の赤の置き場（PLAYWRIGHT_JUNIT_OUTPUT_NAME のフォルダ・無ければ junit/）
  write_red(part, step, reason)  台の赤の JUnit を書き、書いた道を返す
部品を入れずに Python だけで動く（urllib・ElementTree）。
"""
from __future__ import annotations

import os
import pathlib
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

INFRA = 3   # 台が落ちていた時の終わりの番号（試験の赤 1・取り台に届かない 2 と分ける）
ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB_DEFAULT = "http://127.0.0.1:3124"
API_DEFAULT = "http://127.0.0.1:3011"
NEEDS = {"73": ["apps/bridge/dist/browser.js"]}   # 段ごとに、流す前に在るはずの組み立て（K-379 の G73 は組み立てた Bridge）
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # 127.0.0.1 へは proxy の env があっても通さない


def enabled(env) -> bool:
    return (env.get("WEB_PROBE") or "") == "1"


def targets(env) -> list[str]:
    web = (env.get("BASE_URL") or WEB_DEFAULT).rstrip("/")
    api = (env.get("API_BASE") or API_DEFAULT).rstrip("/")
    return [f"{web}/dev/k/showcase", f"{api}/health"]


def _reach(url: str, timeout: float) -> str | None:
    """届けば None・届かなければ訳"""
    try:
        with _OPENER.open(url, timeout=timeout) as r:
            code = r.status
    except urllib.error.HTTPError as e:
        code = e.code
    except (urllib.error.URLError, OSError, ValueError) as e:
        return str(getattr(e, "reason", e))
    return None if code < 400 else f"答えの番号 {code}"


def probe(urls: list[str], timeout: float = 5, tries: int = 2) -> str | None:
    """どの住所にも届けば None。届かない住所があれば（試し直しても同じ時だけ）その住所と訳を並べた字"""
    bad: list[str] = []
    for url in urls:
        why = None
        for _ in range(max(1, tries)):
            why = _reach(url, timeout)
            if why is None:
                break
        if why is not None:
            bad.append(f"{url} に届かない（{why}）")
    return "・".join(bad) if bad else None


def missing_files(gid: str, root: str | os.PathLike | None = None) -> list[str]:
    base = pathlib.Path(root) if root is not None else ROOT
    return [p for p in NEEDS.get(str(gid), []) if not (base / p).exists()]


def junit_dir() -> str:
    out = os.environ.get("PLAYWRIGHT_JUNIT_OUTPUT_NAME") or ""
    return os.path.abspath(os.path.dirname(out)) if out else os.path.abspath("junit")


def write_red(part: str, step: str, reason: str) -> str:
    """台の赤の JUnit（testcase 1 つ）を web-infra-<組>-<段>.xml に書き、書いた道を返す"""
    d = junit_dir()
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, f"web-infra-{part}-{step}.xml")
    suites = ET.Element("testsuites", tests="1", failures="1")
    suite = ET.SubElement(suites, "testsuite", name=f"台の赤 {part} {step}", tests="1", failures="1")
    case = ET.SubElement(suite, "testcase", classname="台", name=f"台の赤 {part} {step}")
    fail = ET.SubElement(case, "failure", message=reason, type="infra")
    fail.text = reason
    ET.ElementTree(suites).write(path, encoding="utf-8", xml_declaration=True)
    print(f"★ 台の赤 {part} {step}：{reason}（この組の残りは流さない・{path}）", flush=True)
    return path
