# spec-sync の検査（組織のスキルの写し・K-34・K-621）

組織のスキル `spec-sync-orchestrator`（`~/.claude/skills/spec-sync-orchestrator/assets/scripts`）の検査の写し。
CI の台（VM）にはスキルが無いので、spec-sync はこのフォルダの版で回す（2026-11-04 高本さん：リポジトリに置き、組織へも）。
写しは手で直さない。スキルを直したら写し直す（下の手順）。

## 写した物と写さない物

| ファイル | 写し方 | 理由 |
|---|---|---|
| `spec_sync_record.py` | そのまま | 記録を書く（`write`）・古さを中身の印（sha256）で見る（`check`）・実機の証拠の印（`fingerprint`）。G27 の段と S07b が使う |
| `spec-validator.py` | そのまま | 全段（A〜P・T・L）と `--tier` の入口。`audit-manifest.yaml` を同じフォルダから読む |
| `tier_g.py` | そのまま | 境界（G） |
| `project_audit.py` | そのまま | プロジェクト全体の棚卸し（P）。`audit-manifest.yaml` の P の段が名指しするので、実体がこのフォルダに要る |
| `audit-manifest.yaml` | そのまま | 監査の段の台帳（spec-validator と spec_sync_record が読む） |
| `tier_d.py` | スキルの版＋Kaname の差 | 振る舞いの波及（D）。差は下の表 |
| `tier_h.py` | スキルの版＋Kaname の差 | 関門（H）。差は下の表 |
| `layer_audit.py` | 写さない | 台帳の L は `prefer_project` で `scripts/ci/layer_audit.py` を使う。写しても使われない 2 本目になる |
| `trace_gate.py` | 写さない | 台帳の T は `prefer_project` で `scripts/ci/trace_gate.py` を使う。同上 |
| `skill_impl_gate.py` | 写さない | スキル自身の台帳の自己検査で、プロジェクトの監査の段ではない |
| `spec-scan.py` | 写さない | 影響範囲の下調べで、監査の段ではない |

## Kaname の差（写し直すたびに当て直す・スキルには戻さない＝PM の決め 2026-11-29）

| ファイル | 差 | 由来 |
|---|---|---|
| `tier_d.py` | 地図の `screen_mock_index` を読み、画面とモックの対応表から `MOCKS` を作る。理由つきの `mock_only`（絵が無く開発用のモックを正にした画面）を `MOCK_ONLY` にする（`resolve_mocks` の直後の 12 行） | K-45・K-624 |
| `tier_d.py` | D6 の `made = set(MOCKS)` を `made = set(MOCKS) \| MOCK_ONLY` にする | K-624 |
| `tier_h.py` | `read_ledger` の中で、例外台帳の表の行（`\| X-NN \| 関門 \| 迂回箇所 \| 理由 \| 代替統制 \| 期限 \| 状態 \|`）は迂回箇所の欄のバッククォートの道と期限の欄の日付だけを読み、状態が「有効」で期限が過ぎた物だけを切れとする（11 行） | K-34 |

組織のスキルへの差分（KN-50 の patch：`command` で書いた行・しまった画面の見本・バッククォートのフォルダ）は、スキルに戻した（2026-11-29 の版に入っている）。

## 写した版の印

そのまま写した 5 つの sha256（ファイルのバイトのまま）。今のファイルと違えば `scripts/ci/k621_spec_sync_test.py`（K621-SYNC-010）が赤。

| ファイル | sha256 |
|---|---|
| `spec_sync_record.py` | `52494265132d9055fe0edd3c418ac1b6bc1409457cb5e1e264f39c26b7d876f1` |
| `spec-validator.py` | `f76863e013bf359d07b6e117f0b13bdbca4a48ab9c7e017cf99385f2bcee27cc` |
| `tier_g.py` | `2a7dfedd808c186d6cbc7909d9ed7093d7103292b6506af104342585a5a1d10e` |
| `project_audit.py` | `712e8570db420c1c6e265f1bcdee6646aa2205c7d9908f4be8c3c767aaec8b91` |
| `audit-manifest.yaml` | `319831edee970b587c75d977a52ffff9eb5075f078fac82916cec8d269d142fd` |

## 写し直す手順

```bash
S=~/.claude/skills/spec-sync-orchestrator/assets/scripts
cp $S/{spec_sync_record.py,spec-validator.py,tier_g.py,project_audit.py,audit-manifest.yaml,tier_d.py,tier_h.py} scripts/spec-sync/
# tier_d.py・tier_h.py に上の「Kaname の差」を当て直す（diff $S/tier_d.py scripts/spec-sync/tier_d.py が表の差だけになる）
shasum -a 256 scripts/spec-sync/{spec_sync_record.py,spec-validator.py,tier_g.py,project_audit.py,audit-manifest.yaml}
# 出た印で上の「写した版の印」の表を書き直す
```

## 記録の書き方と確かめ方

```bash
python3 scripts/spec-sync/spec_sync_record.py write --project-root .   # 監査の全段が pass のときだけ、正本の印（sources_sha256）つきの記録を書く
python3 scripts/spec-sync/spec_sync_record.py check --project-root .   # 直近の記録の印と今の正本の印を比べる（G27 の段・S07b）
```

正本は `spec-dependencies.yaml` の `decision_traceability.sources`（Kaname は `01_hearing/決定ログ_進行中.md`）。
古さは更新時刻ではなく中身の印で見る（時刻は git が木を取り出す順で入れ替わる）。
記録の確かめは layer_checks（L の段）に入れない：`write` は L を含む全段の緑を要るので、L の中にあると正本が変わった瞬間に抜けられなくなる。

## 回し方

```bash
python3 scripts/spec-sync/spec-validator.py --project-root . --tier g   # 境界
python3 scripts/spec-sync/spec-validator.py --project-root . --tier h   # 関門
python3 scripts/spec-sync/spec-validator.py --project-root . --tier d   # 振る舞いの波及
python3 scripts/spec-sync/spec-validator.py --project-root . --tier f   # 下流の分解
python3 scripts/spec-sync/project_audit.py --project-root . --json      # プロジェクト全体の棚卸し（P）を単独で（--tier には p が無い）
python3 scripts/spec-sync/spec-validator.py --project-root .            # --tier なし：A〜P・T・L の全段（--tier は a b c d f g h t）
```
