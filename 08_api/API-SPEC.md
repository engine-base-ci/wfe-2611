# Kaname API 設計書 v1.0（2026-12-11 凍結）

> 信頼源は `08_api/endpoints.json` と `openapi.yaml`（05_flow/build_api.py が機械生成）。

## 1. 設計方針

- REST・独立 API 層（Hono・TypeScript）・契約は OpenAPI 3.0.3・URL 版（/api/v1）。Web・Bridge・将来のアプリが同じ契約を叩く（D-043・D-051）
- 認証はトークンベース。失効は `sessions` 表（退会・停止・権限変更・パスワード変更で即失効）。API 層は冒頭で `SET LOCAL app.tenant_id / app.user_id / app.role`
- 副作用の順序：認可 → ポリシー → 承認 → 副作用 → 記録。書き込み系 endpoint は関門（C1〜C8）を必ず通る
- 運営（ops）は既定で顧客の行を読めない。`support_access_grants` があるときだけ

## 2. エンドポイント一覧

| ID | メソッド | パス | 説明 | 行為 | 画面 | 役割 | 関門 | 4xx |
|---|---|---|---|---|---|---|---|---|
| EP-001 | GET | `/api/v1/action_runs/:id` | 取得（action_runs）— AI に任せる | A104 | 1 | member |  | 401 403 404 422 429 502 403 403 503 |
| EP-002 | POST | `/api/v1/action_runs/:id/progress` | 作成・実行（action_runs）— AI に任せる | A104 | 1 | member | C2 C3 C5 | 401 403 404 409 422 409 409 503 413 429 502 403 403 503 |
| EP-003 | POST | `/api/v1/action_runs/:id/result` | 作成・実行（action_runs）— AI に任せる | A104 | 1 | member | C2 C3 C5 | 401 403 404 409 422 409 503 413 429 502 403 403 503 |
| EP-004 | POST | `/api/v1/action_runs/:id/stop` | 作成・実行（action_runs）— AI を止める・承認を取り下げる | A89 | 1 | member | C2 C5 | 401 403 404 409 422 503 413 429 502 403 403 503 |
| EP-005 | POST | `/api/v1/action_runs/:id/takeover` | 作成・実行（action_runs）— 止まった理由を見て一手を打つ（P | A57 | 1 | member | C2 | 401 403 404 409 422 409 409 503 413 429 403 403 503 |
| EP-006 | GET | `/api/v1/ai-connections` | 取得（ai-connections）— 人を招く（層・権限の束） | A36 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-007 | DELETE | `/api/v1/ai-connections/:id` | 削除（ai-connections）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 404 422 503 429 403 403 503 |
| EP-008 | GET | `/api/v1/approvals/:id` | 取得（approvals）— 承認する／自分で直す／差し戻す／止める | A15 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-009 | POST | `/api/v1/approvals/:id/approve` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 | 1 | member | C2 | 401 403 404 409 422 422 503 413 429 403 403 503 |
| EP-010 | POST | `/api/v1/approvals/:id/edit` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 | 1 | member | C2 | 401 403 404 409 422 409 409 503 413 429 403 403 503 |
| EP-011 | POST | `/api/v1/approvals/:id/return` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 | 1 | member | C2 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-012 | POST | `/api/v1/approvals/:id/stop` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 A89 | 1 | member | C2 C5 | 401 403 404 409 422 503 413 429 502 403 403 503 |
| EP-013 | POST | `/api/v1/approvals/:id/withdraw` | 作成・実行（approvals）— AI を止める・承認を取り下げる | A89 | 1 | member | C2 C5 | 401 403 404 409 422 409 409 503 413 429 502 403 403 503 |
| EP-014 | POST | `/api/v1/approvals/bulk` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-015 | POST | `/api/v1/approvals/bulk/preview` | 作成・実行（approvals）— 承認する／自分で直す／差し戻す／止め | A15 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-016 | GET | `/api/v1/approvals/history` | 取得（approvals）— 自分が決めた AI の成果物の承認を、決め | A15 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-017 | GET | `/api/v1/approvals/queue` | 取得（approvals）— 承認する／自分で直す／差し戻す／止める | A15 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-018 | GET | `/api/v1/artifact_versions/:id` | 取得（artifact_versions）— チケットの中身（区画）を書 | A101 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-019 | POST | `/api/v1/artifact_versions/:id/restore` | 作成・実行（artifact_versions）— 自分のAIの返事を成 | A95 | 1 | member | C2 C4 | 401 403 404 409 422 413 429 403 403 503 |
| EP-020 | PATCH | `/api/v1/artifacts/:id` | 更新（artifacts）— 自分のAIの返事を成果物に書き出し、会話の | A95 | 1 | member | C2 C4 | 401 403 404 422 413 429 403 403 503 |
| EP-021 | GET | `/api/v1/audit_events` | 取得（audit_events）— 会社の記録を新しい順に読む（札・人・ | A33 | 1 | member |  | 401 403 422 422 422 429 403 403 503 |
| EP-022 | GET | `/api/v1/auth/invitations/:token` | 取得（auth）— 招待を受けて参加する（今のアカウントで別のテナントに | A03 | 1 | public |  | 422 404 503 429 503 |
| EP-023 | POST | `/api/v1/auth/invitations/:token/accept` | 作成・実行（auth）— 招待を受けて参加する（今のアカウントで別のテナ | A03 A96 | 1 | public | C2 | 422 403 403 404 409 409 410 422 409 503 413 429 503 |
| EP-024 | POST | `/api/v1/auth/invitations/:token/resend-request` | 作成・実行（auth）— 招待を受けて参加する（今のアカウントで別のテナ | A03 | 1 | public | C2 C6 | 409 422 404 410 503 413 429 503 |
| EP-025 | POST | `/api/v1/auth/invitations/confirm` | 作成・実行（auth）— 招待を受けて参加する（今のアカウントで別のテナ | A03 A96 | 1 | public | C2 | 422 403 404 409 410 503 413 429 503 |
| EP-026 | GET | `/api/v1/auth/oauth/consent` | 取得（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | member |  | 401 403 422 404 503 429 403 403 503 |
| EP-027 | POST | `/api/v1/auth/oauth/consent` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | member | C2 | 401 403 409 422 404 403 503 413 429 403 403 503 |
| EP-028 | POST | `/api/v1/auth/ops-setup` | 作成・実行（auth）— 運営の人を足し、できることを決める | A134 | 1 | public | C2 C4 | 422 409 503 413 429 503 |
| EP-029 | POST | `/api/v1/auth/password/forgot` | 作成・実行（auth）— パスワードを再設定する | A31 | 1 | public | C2 C6 | 422 413 429 503 |
| EP-030 | POST | `/api/v1/auth/password/reset` | 作成・実行（auth）— パスワードを再設定する | A31 | 1 | public | C2 C6 | 422 410 409 500 413 429 503 |
| EP-031 | POST | `/api/v1/auth/recovery/admin-request` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | public | C2 C6 | 409 422 401 500 413 429 503 |
| EP-032 | GET | `/api/v1/auth/service-status` | 取得（auth）— ログインする（パスキー／パスワード＋2 段階）／ログ | A13 A135 | 2 | public |  | 422 500 429 503 |
| EP-033 | POST | `/api/v1/auth/sign-in` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | public | C2 | 409 422 401 403 403 422 422 429 500 503 413 429 503 |
| EP-034 | POST | `/api/v1/auth/sign-out` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | member | C2 | 401 403 409 422 413 429 503 |
| EP-035 | POST | `/api/v1/auth/sign-up` | 作成・実行（auth）— アカウントを作る（会社名が空なら本人の名前で個 | A01 A96 | 1 | public | C2 | 409 422 500 413 429 503 |
| EP-036 | POST | `/api/v1/auth/sign-up/resend` | 作成・実行（auth）— アカウントを作る（会社名が空なら本人の名前で個 | A01 | 1 | public | C2 | 409 422 413 429 503 |
| EP-037 | GET | `/api/v1/auth/sign-up/status` | 取得（auth）— アカウントを作る（会社名が空なら本人の名前で個人のテ | A01 | 1 | public |  | 422 429 503 |
| EP-038 | POST | `/api/v1/auth/sign-up/verify` | 作成・実行（auth）— メールを確認して本人だと示す | A02 | 1 | public | C2 C6 | 409 422 410 500 413 429 503 |
| EP-039 | POST | `/api/v1/auth/step-up` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | member | C2 | 401 403 409 422 413 429 403 503 |
| EP-040 | POST | `/api/v1/auth/terms/consent` | 作成・実行（auth）— 規約に同意する（どの版に同意したかが残る） | A96 | 1 | member | C2 | 401 403 409 422 500 413 429 503 |
| EP-041 | GET | `/api/v1/auth/terms/current` | 取得（auth）— 規約に同意する（どの版に同意したかが残る） | A96 | 1 | public |  | 422 500 429 503 |
| EP-042 | POST | `/api/v1/auth/two-factor/verify` | 作成・実行（auth）— ログインする（パスキー／パスワード＋2 段階） | A13 | 1 | public | C2 | 409 422 401 401 403 422 429 500 403 503 413 429 503 |
| EP-043 | POST | `/api/v1/bridge/browser` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 409 422 413 429 502 503 |
| EP-044 | POST | `/api/v1/bridge/claim` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | public | C1 C2 C4 | 409 422 404 413 429 502 503 |
| EP-045 | POST | `/api/v1/bridge/credentials/:id/check-result` | 作成・実行（bridge）— 設定（ログイン情報・API キー・決まった | A10 | 1 | device | C2 C8 | 401 403 404 409 422 503 413 429 503 |
| EP-046 | POST | `/api/v1/bridge/credentials/resolve` | 作成・実行（bridge）— 設定（ログイン情報・API キー・決まった | A10 | 1 | device | C2 C8 | 401 403 409 422 403 403 404 502 503 503 413 429 503 |
| EP-047 | GET | `/api/v1/bridge/devices` | 取得（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C4 | 401 403 422 429 502 403 403 503 |
| EP-048 | PATCH | `/api/v1/bridge/devices/:id` | 更新（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C1 C2 C4 | 401 403 404 422 413 429 502 403 403 503 |
| EP-049 | DELETE | `/api/v1/bridge/devices/:id` | 削除（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C1 C2 C4 | 401 403 404 422 429 502 403 403 503 |
| EP-050 | POST | `/api/v1/bridge/devices/:id/browser-check` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C1 C2 C4 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-051 | POST | `/api/v1/bridge/devices/:id/probe` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C1 C2 C4 | 401 403 404 409 422 409 413 429 502 403 403 503 |
| EP-052 | GET | `/api/v1/bridge/embedding-model` | 取得（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C4 | 401 403 422 404 503 429 502 503 |
| EP-053 | POST | `/api/v1/bridge/embedding-queries/take` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 409 422 413 429 502 503 |
| EP-054 | POST | `/api/v1/bridge/embeddings` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 409 422 404 413 429 502 503 |
| EP-055 | POST | `/api/v1/bridge/embeddings/take` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 409 422 413 429 502 503 |
| EP-056 | GET | `/api/v1/bridge/files/:ref` | 取得（bridge）— AI に任せる | A104 | 1 | device |  | 401 403 422 404 502 503 429 502 503 |
| EP-057 | POST | `/api/v1/bridge/heartbeat` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 409 422 413 429 502 503 |
| EP-058 | POST | `/api/v1/bridge/jobs/:id/artifacts` | 作成・実行（bridge）— 自分のAIの返事を成果物に書き出し、会話の | A95 | 1 | device | C2 C4 | 401 403 404 409 422 413 429 503 |
| EP-059 | POST | `/api/v1/bridge/jobs/:id/browser` | 作成・実行（bridge）— AI に任せる | A104 | 1 | device | C2 C3 C5 | 401 403 404 409 422 503 413 429 502 503 |
| EP-060 | POST | `/api/v1/bridge/jobs/:id/client-request-draft` | 作成・実行（bridge）— 届いた依頼を受けてチケットにする／断る | A122 | 1 | device | C2 C3 | 401 403 404 409 422 413 429 502 503 |
| EP-061 | GET | `/api/v1/bridge/jobs/:id/control` | 取得（bridge）— AI に任せる | A104 | 1 | device |  | 401 403 404 422 429 502 503 |
| EP-062 | POST | `/api/v1/bridge/jobs/:id/conversation-entries` | 作成・実行（bridge）— 自分の AI に指示する・相談する（会話・ | A20 | 1 | device | C2 C3 C4 | 401 403 404 409 422 503 413 429 502 503 |
| EP-063 | POST | `/api/v1/bridge/jobs/:id/finish` | 作成・実行（bridge）— AI に任せる | A104 | 1 | device | C2 C3 C5 | 401 403 404 409 422 413 429 502 503 |
| EP-064 | POST | `/api/v1/bridge/jobs/:id/progress` | 作成・実行（bridge）— AI に任せる | A104 | 1 | device | C2 C3 C5 | 401 403 404 409 422 413 429 502 503 |
| EP-065 | POST | `/api/v1/bridge/jobs/:id/questions` | 作成・実行（bridge）— 自分のAIの許可に答える・許可のモードを選 | A91 | 1 | device | C2 C5 | 401 403 404 409 422 413 429 502 503 |
| EP-066 | GET | `/api/v1/bridge/jobs/:id/questions/:qid` | 取得（bridge）— 自分のAIの許可に答える・許可のモードを選ぶ | A91 | 1 | device |  | 401 403 404 422 429 502 503 |
| EP-067 | POST | `/api/v1/bridge/jobs/:id/tools/:name` | 作成・実行（bridge）— AI に任せる | A104 | 1 | device | C2 C3 C5 | 401 403 404 409 422 413 429 502 503 |
| EP-068 | POST | `/api/v1/bridge/jobs/take` | 作成・実行（bridge）— AI に任せる | A104 | 1 | device | C2 C3 C5 | 401 403 409 422 413 429 502 503 |
| EP-069 | GET | `/api/v1/bridge/mirror-targets` | 取得（conversations）— PC が写し漏れを取り戻す先を読む | A20 | 1 | device | C4 | 401 403 422 503 429 502 503 |
| EP-070 | POST | `/api/v1/bridge/pairing-codes` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C1 C2 C4 | 401 403 409 422 413 429 502 403 403 503 |
| EP-071 | POST | `/api/v1/bridge/probes/:id/result` | 作成・実行（bridge）— 自分の PC をつなぐ | A09 | 1 | device | C1 C2 C4 | 401 403 404 409 422 413 429 502 503 |
| EP-072 | GET | `/api/v1/bridge/releases/:name/file` | 取得（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C4 | 401 403 422 404 404 503 429 502 403 403 503 |
| EP-073 | GET | `/api/v1/bridge/releases/latest` | 取得（bridge）— 自分の PC をつなぐ | A09 | 1 | member | C4 | 401 403 422 503 429 502 403 403 503 |
| EP-074 | POST | `/api/v1/bridge/usage` | 作成・実行（bridge）— 自分のAIの使用量（サブスクの 5 時間の | A94 | 1 | device | C2 | 401 403 409 422 413 429 503 |
| EP-075 | GET | `/api/v1/client_requests` | 取得（client_requests）— 届いた依頼を受けてチケットにす | A122 | 1 | member |  | 401 403 422 429 502 403 403 503 |
| EP-076 | GET | `/api/v1/client_requests/:id` | 取得（client_requests）— 届いた依頼を受けてチケットにす | A122 | 1 | member |  | 401 403 404 422 429 502 403 403 503 |
| EP-077 | PATCH | `/api/v1/client_requests/:id` | 更新（client_requests）— 届いた依頼を受けてチケットにす | A122 | 1 | member | C2 C3 | 401 403 404 422 404 409 413 429 502 403 403 503 |
| EP-078 | POST | `/api/v1/client_requests/:id/accept` | 作成・実行（client_requests）— 届いた依頼を受けてチケッ | A122 | 1 | member | C2 C3 | 401 403 404 409 422 503 413 429 502 403 403 503 |
| EP-079 | POST | `/api/v1/client_requests/:id/decline` | 作成・実行（client_requests）— 届いた依頼を受けてチケッ | A122 | 1 | member | C2 C3 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-080 | POST | `/api/v1/client_requests/:id/draft` | 作成・実行（client_requests）— 届いた依頼を受けてチケッ | A122 | 1 | member | C2 C3 | 401 403 404 409 422 409 409 413 429 502 403 403 503 |
| EP-081 | POST | `/api/v1/client_requests/:id/reply` | 作成・実行（client_requests）— 届いた依頼を受けてチケッ | A122 | 1 | member | C2 C3 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-082 | GET | `/api/v1/clones/me` | 取得（clones）— 自分の AI に指示する・相談する（会話・添付・ | A20 | 1 | member | C4 | 401 403 422 429 502 403 403 503 |
| EP-083 | PATCH | `/api/v1/clones/me` | 更新（clones）— 自分のAIの許可に答える・許可のモードを選ぶ | A91 | 1 | member | C2 C5 | 401 403 422 413 429 502 403 403 503 |
| EP-084 | GET | `/api/v1/clones/me/activity` | 取得（action_runs）— 自分の分身が終えた実行を新しい順に読む | A53 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-085 | GET | `/api/v1/clones/me/growth` | 取得（clones）— 分身がやったことを見る → チケットへ戻る | A53 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-086 | GET | `/api/v1/clones/me/now` | 取得（clones）— 分身がやったことを見る → チケットへ戻る | A53 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-087 | GET | `/api/v1/conversations` | 取得（conversations）— 自分の AI との会話の一覧（新し | A88 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-088 | POST | `/api/v1/conversations` | 作成・実行（conversations）— 自分の AI と壁打ちしてチ | A100 A88 | 1 | member | C2 C3 | 401 403 409 422 413 429 502 403 403 503 |
| EP-089 | GET | `/api/v1/conversations/:id` | 取得（conversations）— 自分のAIとの会話を分けて始める・ | A88 | 1 | member |  | 401 403 404 422 503 429 403 403 503 |
| EP-090 | PATCH | `/api/v1/conversations/:id` | 更新（conversations）— 自分のAIとの会話を分けて始める・ | A88 | 1 | member | C2 | 401 403 404 422 413 429 403 403 503 |
| EP-091 | DELETE | `/api/v1/conversations/:id` | 削除（conversations）— 自分のAIとの会話を分けて始める・ | A88 | 1 | member | C2 | 401 403 404 422 429 403 403 503 |
| EP-092 | POST | `/api/v1/conversations/:id/attachments` | 作成・実行（conversations）— 資料や画像を付けて自分のAI | A90 | 1 | member | C2 C4 C5 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-093 | GET | `/api/v1/conversations/:id/messages` | 取得（messages）— 会話の行の続き（これより古い分・各回は古い順 | A20 | 1 | member | C4 | 401 403 404 422 503 429 502 403 403 503 |
| EP-094 | POST | `/api/v1/conversations/:id/messages` | 作成・実行（conversations）— 自分の AI と壁打ちしてチ | A100 A20 | 1 | member | C2 C3 C4 | 401 403 404 409 422 409 409 503 413 429 502 403 403 503 |
| EP-095 | POST | `/api/v1/conversations/:id/permissions/:pid` | 作成・実行（conversations）— 自分のAIの許可に答える・許 | A91 | 1 | member | C2 C5 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-096 | POST | `/api/v1/conversations/:id/stop` | 作成・実行（conversations）— 自分の AI に指示する・相 | A20 | 1 | member | C2 C3 C4 | 401 403 404 409 422 503 413 429 502 403 403 503 |
| EP-097 | GET | `/api/v1/conversations/:id/stream` | 取得（conversations）— 自分の AI に指示する・相談する | A20 | 1 | member | C4 | 401 403 404 422 503 503 429 502 403 403 503 |
| EP-098 | GET | `/api/v1/credentials` | 取得（credentials）— 預けたログイン情報を名前の順に見る（自 | A10 | 1 | member | C8 | 401 403 422 429 403 403 503 |
| EP-099 | POST | `/api/v1/credentials` | 作成・実行（credentials）— 設定（ログイン情報・API キー | A10 | 1 | member | C2 C8 | 401 403 409 422 403 409 502 503 413 429 403 403 503 |
| EP-100 | PATCH | `/api/v1/credentials/:id` | 更新（credentials）— 設定（ログイン情報・API キー・決ま | A10 | 1 | member | C2 C8 | 401 403 404 422 403 409 409 409 502 503 413 429 403 403 503 |
| EP-101 | DELETE | `/api/v1/credentials/:id` | 削除（credentials）— 設定（ログイン情報・API キー・決ま | A10 | 1 | member | C2 C8 | 401 403 404 422 503 429 403 403 503 |
| EP-102 | POST | `/api/v1/credentials/:id/login-check` | 作成・実行（credentials）— 設定（ログイン情報・API キー | A10 | 1 | member | C2 C8 | 401 403 404 409 422 409 409 503 413 429 403 403 503 |
| EP-103 | POST | `/api/v1/credentials/:id/login-check/answer` | 作成・実行（credentials）— 設定（ログイン情報・API キー | A10 | 1 | member | C2 C8 | 401 403 404 409 422 404 503 413 429 403 403 503 |
| EP-104 | GET | `/api/v1/guest-groups` | 取得（guest-groups）— 人を招く（層・権限の束） | A36 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-105 | POST | `/api/v1/guest-groups` | 作成・実行（guest-groups）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-106 | PATCH | `/api/v1/guest-groups/:id` | 更新（guest-groups）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 404 422 409 413 429 403 403 503 |
| EP-107 | DELETE | `/api/v1/guest-groups/:id` | 削除（guest-groups）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 404 422 429 403 403 503 |
| EP-108 | GET | `/api/v1/handover_rules` | 取得（handover_rules）— 渡すときに一緒に切り替えるものの | A110 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-109 | GET | `/api/v1/inquiries` | 取得（inquiries）— 自分の問い合わせ（新しい順・返事ありの印つ | A67 | 1 | member | C4 | 401 403 422 429 403 403 503 |
| EP-110 | POST | `/api/v1/inquiries` | 作成・実行（inquiries）— 運営に問い合わせる | A67 | 1 | member | C2 C4 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-111 | GET | `/api/v1/inquiries/:id` | 取得（inquiries）— 運営に問い合わせる | A67 | 1 | member | C4 | 401 403 404 422 429 403 403 503 |
| EP-112 | POST | `/api/v1/inquiries/:id/messages` | 作成・実行（inquiries）— 運営に問い合わせる | A67 | 1 | member | C2 C4 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-113 | POST | `/api/v1/inquiries/:id/resolve` | 作成・実行（inquiries）— 運営に問い合わせる | A67 | 1 | member | C2 C4 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-114 | POST | `/api/v1/inquiries/attachments` | 作成・実行（inquiries）— 運営に問い合わせる | A67 | 1 | member | C2 C4 C6 | 401 403 409 422 413 429 403 403 503 |
| EP-115 | POST | `/api/v1/invitations` | 作成・実行（invitations）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-116 | DELETE | `/api/v1/invitations/:id` | 削除（invitations）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 404 422 409 503 429 403 403 503 |
| EP-117 | POST | `/api/v1/invitations/:id/resend` | 作成・実行（invitations）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-118 | POST | `/api/v1/invitations/link` | 作成・実行（invitations）— 人を招く（層・権限の束） | A36 | 1 | member | C2 C6 | 401 403 422 404 503 409 413 429 403 403 503 |
| EP-119 | GET | `/api/v1/invoices/:id/pdf` | 取得（invoices）— プラン・利用量・請求書を見る | A69 | 1 | member |  | 401 403 404 422 409 429 403 403 503 |
| EP-120 | GET | `/api/v1/knowledge/approvals` | 取得（knowledge_requests）— 自分が承認できる承認待ち | A136 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-121 | POST | `/api/v1/knowledge/folders` | 作成・実行（knowledge）— ナレッジのページを書く・直す（会社・ | A114 | 1 | member | C2 | 401 403 409 422 404 409 503 413 429 403 403 503 |
| EP-122 | PATCH | `/api/v1/knowledge/folders/:id` | 更新（knowledge）— ナレッジのページを書く・直す（会社・グルー | A114 | 1 | member | C2 | 401 403 404 422 409 409 409 409 503 413 429 403 403 503 |
| EP-123 | DELETE | `/api/v1/knowledge/folders/:id` | 削除（knowledge）— ナレッジのページを書く・直す（会社・グルー | A114 | 1 | member | C2 | 401 403 404 422 409 409 503 429 403 403 503 |
| EP-124 | DELETE | `/api/v1/knowledge/requests/:id` | 削除（knowledge）— ナレッジを上の棚に上げる・グループを選んで | A136 | 1 | member | C2 C6 | 401 403 404 422 409 503 429 403 403 503 |
| EP-125 | POST | `/api/v1/knowledge/requests/:id/approve` | 作成・実行（knowledge）— ナレッジを上の棚に上げる・グループを | A136 | 1 | member | C2 C6 | 401 403 404 409 422 409 409 503 413 429 403 403 503 |
| EP-126 | POST | `/api/v1/knowledge/requests/:id/decline` | 作成・実行（knowledge）— ナレッジを上の棚に上げる・グループを | A136 | 1 | member | C2 C6 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-127 | POST | `/api/v1/knowledge/requests/:id/dismiss` | 作成・実行（knowledge）— ナレッジを上の棚に上げる・グループを | A136 | 1 | member | C2 C6 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-128 | GET | `/api/v1/knowledge/review` | 取得（knowledge）— 見直すページを確かめる（承認待ち・使われて | A93 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-129 | GET | `/api/v1/knowledge/shares` | 取得（knowledge）— ナレッジを上の棚に上げる・グループを選んで | A136 | 1 | member |  | 401 403 422 404 503 429 403 403 503 |
| EP-130 | PUT | `/api/v1/knowledge/shares` | 置き換え（knowledge）— ナレッジを上の棚に上げる・グループを選 | A136 | 1 | member | C2 C6 | 401 403 422 404 409 409 409 409 409 503 413 429 403 403 503 |
| EP-131 | POST | `/api/v1/knowledge/similar` | 作成・実行（knowledge）— ナレッジのページを書く・直す（会社・ | A114 | 1 | member | C2 | 401 403 422 503 413 429 403 403 503 |
| EP-132 | GET | `/api/v1/knowledge/tree` | 取得（knowledge）— ナレッジのページを書く・直す（会社・グルー | A114 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-133 | POST | `/api/v1/knowledge_pages` | 作成・実行（knowledge_pages）— ナレッジのページを書く・ | A114 | 1 | member | C2 | 401 403 409 422 404 503 413 429 403 403 503 |
| EP-134 | GET | `/api/v1/knowledge_pages/:id` | 取得（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member |  | 401 403 404 422 503 429 403 403 503 |
| EP-135 | PATCH | `/api/v1/knowledge_pages/:id` | 更新（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member | C2 | 401 403 404 422 409 409 503 413 429 403 403 503 |
| EP-136 | DELETE | `/api/v1/knowledge_pages/:id` | 削除（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member | C2 | 401 403 404 422 409 409 409 503 429 403 403 503 |
| EP-137 | POST | `/api/v1/knowledge_pages/:id/copy` | 作成・実行（knowledge_pages）— ナレッジのページを書く・ | A114 | 1 | member | C2 | 401 403 404 409 422 409 503 413 429 403 403 503 |
| EP-138 | PATCH | `/api/v1/knowledge_pages/:id/draft` | 更新（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member | C2 | 401 403 404 422 409 503 413 429 403 403 503 |
| EP-139 | DELETE | `/api/v1/knowledge_pages/:id/draft` | 削除（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member | C2 | 401 403 404 422 409 503 429 403 403 503 |
| EP-140 | PUT | `/api/v1/knowledge_pages/:id/must` | 置き換え（knowledge_pages）— ナレッジのページを書く・直 | A114 | 1 | member | C2 | 401 403 404 422 409 409 409 409 503 413 429 403 403 503 |
| EP-141 | POST | `/api/v1/knowledge_pages/:id/publish` | 作成・実行（knowledge_pages）— ナレッジのページを書く・ | A114 | 1 | member | C2 | 401 403 404 409 422 409 503 413 429 403 403 503 |
| EP-142 | POST | `/api/v1/knowledge_pages/:id/raise` | 作成・実行（knowledge_pages）— ナレッジを上の棚に上げる | A136 | 1 | member | C2 C6 | 401 403 404 409 422 409 409 409 409 409 409 503 413 429 403 403 503 |
| EP-143 | GET | `/api/v1/knowledge_pages/:id/versions` | 取得（knowledge_page_versions）— ページの公開し | A114 | 1 | member |  | 401 403 404 422 503 429 403 403 503 |
| EP-144 | GET | `/api/v1/knowledge_pages/:id/versions/:v` | 取得（knowledge_pages）— ナレッジのページを書く・直す（ | A114 | 1 | member |  | 401 403 404 422 503 429 403 403 503 |
| EP-145 | GET | `/api/v1/layers` | 取得（layers）— 層の名前と並びを見る（order_no の順・消 | A117 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-146 | POST | `/api/v1/layers` | 作成・実行（layers）— グループを作る・直す（メンバーの中） | A117 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-147 | PATCH | `/api/v1/layers/:id` | 更新（layers）— グループを作る・直す（メンバーの中） | A117 | 1 | member | C2 | 401 403 404 422 409 413 429 403 403 503 |
| EP-148 | GET | `/api/v1/me` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 2 | member |  | 401 403 422 429 503 |
| EP-149 | PATCH | `/api/v1/me` | 更新（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 422 422 413 429 403 403 503 |
| EP-150 | GET | `/api/v1/me/ai-connections` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-151 | DELETE | `/api/v1/me/ai-connections/:id` | 削除（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 404 422 503 429 403 403 503 |
| EP-152 | POST | `/api/v1/me/avatar` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 413 422 502 503 413 429 403 403 503 |
| EP-153 | POST | `/api/v1/me/backup-codes` | 作成・実行（me）— 2段階認証を設定する | A04 | 1 | member | C2 C8 | 401 403 409 422 503 413 429 403 403 503 |
| EP-154 | POST | `/api/v1/me/email-change` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 429 502 413 429 403 403 503 |
| EP-155 | DELETE | `/api/v1/me/email-change` | 削除（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 503 429 403 403 503 |
| EP-156 | POST | `/api/v1/me/email-change/verify` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-157 | GET | `/api/v1/me/invitations` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-158 | POST | `/api/v1/me/invitations/:id/accept` | 作成・実行（me）— 招待を受けて参加する（今のアカウントで別のテナント | A03 | 1 | member | C2 | 401 403 404 409 422 410 503 413 429 403 403 503 |
| EP-159 | GET | `/api/v1/me/notification-settings` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member |  | 401 403 422 404 429 403 403 503 |
| EP-160 | PATCH | `/api/v1/me/notification-settings` | 更新（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 422 404 409 413 429 403 403 503 |
| EP-161 | POST | `/api/v1/me/notification-settings/copy` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 404 413 429 403 403 503 |
| EP-162 | PATCH | `/api/v1/me/passkeys/:id` | 更新（me）— パスキーを設定する（パスワードの人は 2 段階認証を設定 | A97 | 1 | member | C2 C8 | 401 403 404 422 413 429 403 403 503 |
| EP-163 | DELETE | `/api/v1/me/passkeys/:id` | 削除（me）— パスキーを設定する（パスワードの人は 2 段階認証を設定 | A97 | 1 | member | C2 C8 | 401 403 404 422 409 429 403 403 503 |
| EP-164 | POST | `/api/v1/me/password` | 作成・実行（me）— パスキーを設定する（パスワードの人は 2 段階認証 | A97 | 1 | member | C2 C8 | 401 403 409 422 413 429 403 403 503 |
| EP-165 | PATCH | `/api/v1/me/password` | 更新（me）— パスキーを設定する（パスワードの人は 2 段階認証を設定 | A97 | 1 | member | C2 C8 | 401 403 422 503 413 429 403 403 503 |
| EP-166 | GET | `/api/v1/me/security` | 取得（me）— 2段階認証を設定する／パスキーを設定する（パスワードの人 | A04 A97 | 1 | member | C8 | 401 403 422 429 403 503 |
| EP-167 | GET | `/api/v1/me/sessions` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-168 | DELETE | `/api/v1/me/sessions/:id` | 削除（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 404 422 409 429 403 403 503 |
| EP-169 | POST | `/api/v1/me/sessions/revoke-others` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-170 | GET | `/api/v1/me/setup-tasks` | 取得（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-171 | POST | `/api/v1/me/setup-tasks/dismiss` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-172 | GET | `/api/v1/me/ticket-drafts` | 取得（me）— チケットを作る（画面で・下書きから） | A99 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-173 | POST | `/api/v1/me/ticket-drafts` | 作成・実行（me）— チケットを作る（画面で・下書きから） | A99 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-174 | DELETE | `/api/v1/me/two-factor` | 削除（me）— 2段階認証を設定する | A04 | 1 | member | C2 C8 | 401 403 409 409 503 429 403 403 503 |
| EP-175 | POST | `/api/v1/me/two-factor/confirm` | 作成・実行（me）— 2段階認証を設定する | A04 | 1 | member | C2 C8 | 401 403 409 422 413 429 403 503 |
| EP-176 | POST | `/api/v1/me/two-factor/enable` | 作成・実行（me）— 2段階認証を設定する | A04 | 1 | member | C2 C8 | 401 403 409 422 413 429 403 503 |
| EP-177 | GET | `/api/v1/me/usage` | 取得（me）— 自分のAIの使用量（サブスクの 5 時間の枠・週の枠とい | A94 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-178 | POST | `/api/v1/me/workspaces` | 作成・実行（me）— アカウントを作る（会社名が空なら本人の名前で個人の | A01 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-179 | DELETE | `/api/v1/me/workspaces/:id` | 削除（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 404 422 409 409 429 403 403 503 |
| EP-180 | POST | `/api/v1/me/workspaces/:id/switch` | 作成・実行（me）— 自分のアカウント・端末・テナント・使用量を整える | A74 | 1 | member | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-181 | GET | `/api/v1/members` | 取得（members）— 振り分ける（責任者・期限・分類・親）。AI と | A103 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-182 | GET | `/api/v1/members/:id` | 取得（members）— メンバーの所属（兼務）・権限を決める | A61 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-183 | PATCH | `/api/v1/members/:id/groups` | 更新（members）— メンバーの所属（兼務）・権限を決める | A61 | 1 | member | C2 | 401 403 404 422 403 404 409 409 409 503 413 429 403 403 503 |
| EP-184 | POST | `/api/v1/members/:id/remove` | 作成・実行（members）— 抜ける人の依存を片付ける | A62 | 1 | member | C2 | 401 403 404 409 422 404 409 409 409 409 413 429 403 403 503 |
| EP-185 | GET | `/api/v1/members/:id/remove-preview` | 取得（members）— 抜ける人の依存を片付ける | A62 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-186 | POST | `/api/v1/members/:id/resume` | 作成・実行（members）— 抜ける人の依存を片付ける | A62 | 1 | member | C2 | 401 403 404 409 422 403 503 413 429 403 403 503 |
| EP-187 | PATCH | `/api/v1/members/:id/role` | 更新（members）— メンバーの所属（兼務）・権限を決める | A61 | 1 | member | C2 | 401 403 404 422 403 404 409 409 409 503 413 429 403 403 503 |
| EP-188 | POST | `/api/v1/members/:id/suspend` | 作成・実行（members）— 抜ける人の依存を片付ける | A62 | 1 | member | C2 | 401 403 404 409 422 403 409 409 503 413 429 403 403 503 |
| EP-189 | POST | `/api/v1/members/:id/two-factor/reset` | 作成・実行（members）— 2段階認証を設定する | A04 | 2 | member | C2 C8 | 401 403 404 409 422 413 429 403 403 503 |
| EP-190 | POST | `/api/v1/messages/:id/artifacts` | 作成・実行（messages）— 自分のAIの返事を成果物に書き出し、会 | A95 | 1 | member | C2 C4 | 401 403 404 409 422 413 429 403 403 503 |
| EP-191 | GET | `/api/v1/notices` | 取得（notices）— 自分に届いたお知らせを新しい順に読む（本文と障 | A68 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-192 | POST | `/api/v1/notices/:id/read` | 作成・実行（notices）— お知らせを見る | A68 | 1 | member | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-193 | GET | `/api/v1/notifications` | 取得（notifications）— 自分宛ての知らせを新しい順に見る（ | A109 | 1 | member |  | 401 403 422 409 429 403 403 503 |
| EP-194 | PATCH | `/api/v1/notifications/:id` | 更新（notifications）— 知らせを見てチケットへ行く | A109 | 1 | member | C2 | 401 403 404 422 413 429 403 403 503 |
| EP-195 | POST | `/api/v1/notifications/read-all` | 作成・実行（notifications）— 知らせを見てチケットへ行く | A109 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-196 | GET | `/api/v1/ops/inquiries` | 取得（inquiries）— 運営の受信箱（箱と何について で絞る・数は | A70 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-197 | GET | `/api/v1/ops/inquiries/:id` | 取得（ops）— 問い合わせに答える | A70 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-198 | PATCH | `/api/v1/ops/inquiries/:id` | 更新（ops）— 問い合わせに答える | A70 | 1 | ops | C2 C6 | 401 403 404 422 409 409 413 429 403 403 503 |
| EP-199 | POST | `/api/v1/ops/inquiries/:id/notes` | 作成・実行（ops）— 問い合わせに答える | A70 | 1 | ops | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-200 | POST | `/api/v1/ops/inquiries/:id/replies` | 作成・実行（ops）— 問い合わせに答える | A70 | 1 | ops | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-201 | GET | `/api/v1/ops/invoice-template` | 取得（ops）— 請求書を出し、入金を記録する | A72 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-202 | PUT | `/api/v1/ops/invoice-template` | 置き換え（ops）— 請求書を出し、入金を記録する | A72 | 1 | ops | C2 | 401 403 422 409 404 413 429 403 403 503 |
| EP-203 | GET | `/api/v1/ops/invoices` | 取得（invoices）— 運営が月ごとの請求書を見る（お支払い待ち・払 | A72 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-204 | POST | `/api/v1/ops/invoices/:id/payments` | 作成・実行（ops）— 請求書を出し、入金を記録する | A72 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-205 | POST | `/api/v1/ops/invoices/issue` | 作成・実行（ops）— 請求書を出し、入金を記録する | A72 | 1 | ops | C2 C4 | 401 403 409 422 409 404 413 429 403 403 503 |
| EP-206 | GET | `/api/v1/ops/mcp_plan_caps` | 取得（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C4 | 401 403 422 404 429 403 403 503 |
| EP-207 | PUT | `/api/v1/ops/mcp_plan_caps` | 置き換え（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C2 C4 C6 | 401 403 422 409 404 413 429 403 403 503 |
| EP-208 | POST | `/api/v1/ops/mcp_plan_caps/impact` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-209 | GET | `/api/v1/ops/members` | 取得（ops_members）— 生きている運営の人を作った順に見る（で | A134 | 1 | ops | C4 | 401 403 422 429 403 403 503 |
| EP-210 | POST | `/api/v1/ops/members` | 作成・実行（ops）— 運営の人を足し、できることを決める | A134 | 1 | ops | C2 C4 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-211 | PATCH | `/api/v1/ops/members/:id` | 更新（ops）— 運営の人を足し、できることを決める | A134 | 1 | ops | C2 C4 | 401 403 404 422 409 409 413 429 403 403 503 |
| EP-212 | DELETE | `/api/v1/ops/members/:id` | 削除（ops）— 運営の人を足し、できることを決める | A134 | 1 | ops | C2 C4 | 401 403 404 422 409 409 429 403 403 503 |
| EP-213 | GET | `/api/v1/ops/notices` | 取得（notices）— 運営のお知らせを新しい順に見る（下書き・予定・ | A71 | 1 | ops |  | 401 403 422 429 403 403 503 |
| EP-214 | POST | `/api/v1/ops/notices` | 作成・実行（ops）— お知らせを出す | A71 | 1 | ops | C2 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-215 | GET | `/api/v1/ops/notices/:id` | 取得（ops）— お知らせを出す | A71 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-216 | PATCH | `/api/v1/ops/notices/:id` | 更新（ops）— お知らせを出す | A71 | 1 | ops | C2 C6 | 401 403 404 422 409 409 413 429 403 403 503 |
| EP-217 | POST | `/api/v1/ops/notices/:id/publish` | 作成・実行（ops）— お知らせを出す | A71 | 1 | ops | C2 C6 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-218 | POST | `/api/v1/ops/notices/:id/updates` | 作成・実行（ops）— お知らせを出す | A71 | 1 | ops | C2 C6 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-219 | GET | `/api/v1/ops/operations` | 取得（ops）— 操作の版を見る（読むだけ） | A80 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-220 | GET | `/api/v1/ops/peek_items/:id` | 取得（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops |  | 401 403 404 422 409 429 403 403 503 |
| EP-221 | DELETE | `/api/v1/ops/peeks/:id` | 削除（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops | C2 | 401 403 404 422 409 429 403 403 503 |
| EP-222 | GET | `/api/v1/ops/plan_history` | 取得（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C4 | 401 403 422 429 403 403 503 |
| EP-223 | GET | `/api/v1/ops/plan_proposals` | 取得（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C4 | 401 403 422 429 403 403 503 |
| EP-224 | POST | `/api/v1/ops/plan_proposals` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 409 422 409 413 429 403 403 503 |
| EP-225 | PATCH | `/api/v1/ops/plan_proposals/:id` | 更新（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C2 C4 C6 | 401 403 404 422 409 409 413 429 403 403 503 |
| EP-226 | POST | `/api/v1/ops/plan_proposals/:id/decide` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-227 | GET | `/api/v1/ops/plan_proposals/:id/impact` | 取得（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C4 | 401 403 404 422 429 403 403 503 |
| EP-228 | POST | `/api/v1/ops/plan_proposals/:id/return` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-229 | POST | `/api/v1/ops/plan_proposals/:id/submit` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-230 | GET | `/api/v1/ops/plans` | 取得（ops）— プランの値段・中身を変える案を作り、別の人が決める | A133 | 1 | ops | C4 | 401 403 422 429 403 403 503 |
| EP-231 | POST | `/api/v1/ops/plans` | 作成・実行（ops）— プランの値段・中身を変える案を作り、別の人が決め | A133 | 1 | ops | C2 C4 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-232 | GET | `/api/v1/ops/pwned` | 取得（security_events）— 照合が使えなかった登録の会社を | A138 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-233 | POST | `/api/v1/ops/pwned/pending/ack` | 作成・実行（ops）— パスワードの照合が使えなかった登録を確かめる（件 | A138 | 1 | ops | C2 | 401 403 409 422 503 404 413 429 403 403 503 |
| EP-234 | GET | `/api/v1/ops/shell` | 取得（ops）— 各ワークスペースの様子を見る（気にかける） | A60 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-235 | GET | `/api/v1/ops/templates` | 取得（distributions）— 運営のひな形（種別・状態・追加項目 | A128 | 1 | ops |  | 401 403 422 429 403 403 503 |
| EP-236 | GET | `/api/v1/ops/templates/:id` | 取得（ops）— ひな形（層・マスタ）を作って配る | A128 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-237 | POST | `/api/v1/ops/templates/:id/versions` | 作成・実行（ops）— ひな形（層・マスタ）を作って配る | A128 | 1 | ops | C2 C6 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-238 | GET | `/api/v1/ops/workspaces` | 取得（tenants）— 全社の一覧（名前・管理者のメールで探す・気にか | A60 | 1 | ops |  | 401 403 422 404 429 403 403 503 |
| EP-239 | GET | `/api/v1/ops/workspaces/:id` | 取得（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-240 | GET | `/api/v1/ops/workspaces/:id/audit` | 取得（ops_audit_events）— 1 社についての運営の人の操 | A64 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-241 | GET | `/api/v1/ops/workspaces/:id/billing` | 取得（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-242 | GET | `/api/v1/ops/workspaces/:id/inquiries` | 取得（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-243 | GET | `/api/v1/ops/workspaces/:id/members` | 取得（ops）— ワークスペースの 1 社を扱う（いまの状態・メンバー・ | A64 | 1 | ops |  | 401 403 404 422 429 403 403 503 |
| EP-244 | POST | `/api/v1/ops/workspaces/:id/members/:mid/resend-verification` | 作成・実行（ops）— ワークスペースの 1 社を扱う（いまの状態・メン | A64 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-245 | POST | `/api/v1/ops/workspaces/:id/notices` | 作成・実行（ops）— ワークスペースの 1 社を扱う（いまの状態・メン | A64 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-246 | GET | `/api/v1/ops/workspaces/:id/peek_items` | 取得（support_access_grants）— 中を見ている間の、 | A64 | 1 | ops |  | 401 403 404 422 409 429 403 403 503 |
| EP-247 | POST | `/api/v1/ops/workspaces/:id/peeks` | 作成・実行（ops）— ワークスペースの 1 社を扱う（いまの状態・メン | A64 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-248 | POST | `/api/v1/ops/workspaces/:id/plan` | 作成・実行（ops）— ワークスペースの 1 社を扱う（いまの状態・メン | A64 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-249 | POST | `/api/v1/ops/workspaces/:id/pwned/ack` | 作成・実行（ops）— パスワードの照合が使えなかった登録を確かめる（件 | A138 | 1 | ops | C2 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-250 | POST | `/api/v1/ops/workspaces/:id/resume` | 作成・実行（ops）— ワークスペースを止める・再開する（理由・先に知ら | A127 | 1 | ops | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-251 | POST | `/api/v1/ops/workspaces/:id/stop` | 作成・実行（ops）— ワークスペースを止める・再開する（理由・先に知ら | A127 | 1 | ops | C2 | 401 403 404 409 422 409 413 429 403 403 503 |
| EP-252 | GET | `/api/v1/portal` | 取得（portal）— 見せてもらったチケットを見る | A125 | 1 | client |  | 401 403 422 404 429 403 403 503 |
| EP-253 | POST | `/api/v1/portal/attachments` | 作成・実行（portal）— 依頼を出す・やり取りする | A124 | 1 | client | C2 C6 | 401 403 409 422 422 503 413 429 403 403 503 |
| EP-254 | GET | `/api/v1/portal/notices` | 取得（portal）— 見せてもらったチケットを見る | A125 | 1 | client |  | 401 403 422 404 429 403 403 503 |
| EP-255 | POST | `/api/v1/portal/requests` | 作成・実行（portal）— 依頼を出す・やり取りする | A124 | 1 | client | C2 C6 | 401 403 409 422 404 413 429 403 403 503 |
| EP-256 | GET | `/api/v1/portal/requests/:id` | 取得（portal）— 依頼を出す・やり取りする | A124 | 1 | client |  | 401 403 404 422 429 403 403 503 |
| EP-257 | POST | `/api/v1/portal/requests/:id/messages` | 作成・実行（portal）— 依頼を出す・やり取りする | A124 | 1 | client | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-258 | POST | `/api/v1/portal/requests/questions` | 作成・実行（portal）— 依頼を出す・やり取りする | A124 | 1 | client | C2 C6 | 401 403 409 422 413 429 403 403 503 |
| EP-259 | GET | `/api/v1/portal/tickets/:id` | 取得（portal）— 見せてもらったチケットを見る | A125 | 1 | client |  | 401 403 404 422 429 403 403 503 |
| EP-260 | POST | `/api/v1/portal/tickets/:id/messages` | 作成・実行（portal）— 見せてもらったチケットを見る | A125 | 1 | client | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-261 | GET | `/api/v1/saved_views` | 取得（saved_views）— 保存した検索条件を名前の順に開く（自分 | A58 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-262 | POST | `/api/v1/saved_views` | 作成・実行（saved_views）— 見え方を切り替える（一覧と詳細・ | A58 | 1 | member | C2 | 401 403 409 422 404 409 422 503 413 429 403 403 503 |
| EP-263 | PATCH | `/api/v1/saved_views/:id` | 更新（saved_views）— 見え方を切り替える（一覧と詳細・カレン | A58 | 1 | member | C2 | 401 403 404 422 409 409 422 413 429 403 403 503 |
| EP-264 | DELETE | `/api/v1/saved_views/:id` | 削除（saved_views）— 見え方を切り替える（一覧と詳細・カレン | A58 | 1 | member | C2 | 401 403 404 422 429 403 403 503 |
| EP-265 | GET | `/api/v1/scopes` | 取得（scopes）— グループを作る・直す（メンバーの中） | A117 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-266 | POST | `/api/v1/scopes` | 作成・実行（scopes）— グループを作る・直す（メンバーの中） | A117 | 1 | member | C2 | 401 403 409 422 404 413 429 403 403 503 |
| EP-267 | PATCH | `/api/v1/scopes/:id` | 更新（scopes）— グループを作る・直す（メンバーの中） | A117 | 1 | member | C2 | 401 403 404 422 409 503 413 429 403 403 503 |
| EP-268 | PUT | `/api/v1/scopes/:id/favorite` | 置き換え（scopes）— 見え方を切り替える（一覧と詳細・カレンダー・ | A58 | 1 | member | C2 | 401 403 404 422 413 429 403 403 503 |
| EP-269 | DELETE | `/api/v1/scopes/:id/favorite` | 削除（scopes）— 見え方を切り替える（一覧と詳細・カレンダー・ガン | A58 | 1 | member | C2 | 401 403 404 422 429 403 403 503 |
| EP-270 | GET | `/api/v1/scopes/:id/overview` | 取得（scopes）— 見え方を切り替える（一覧と詳細・カレンダー・ガン | A58 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-271 | GET | `/api/v1/search` | 取得（search）— 探す（チケット・決定・自分の会話・ナレッジのペー | A21 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-272 | GET | `/api/v1/service-status` | 取得（service-status）— お知らせを見る | A68 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-273 | GET | `/api/v1/shell` | 取得（shell）— 見え方を切り替える（一覧と詳細・カレンダー・ガント | A58 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-274 | PATCH | `/api/v1/test_specs/:id` | 更新（test_specs）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 422 409 409 409 409 503 413 429 502 403 403 503 |
| EP-275 | DELETE | `/api/v1/test_specs/:id` | 削除（test_specs）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 422 409 409 503 429 502 403 403 503 |
| EP-276 | GET | `/api/v1/ticket-field-master` | 取得（custom_fields）— 追加項目を並びの順に全部見る（型・ | A118 | 1 | member |  | 401 403 422 503 429 403 403 503 |
| EP-277 | GET | `/api/v1/ticket-fields` | 取得（custom_fields）— その種別で出す追加項目を並びの順に | A103 | 1 | member |  | 401 403 422 404 429 403 403 503 |
| EP-278 | POST | `/api/v1/ticket-fields` | 作成・実行（ticket-fields）— チケットの設定を整える（種別 | A118 | 1 | member | C2 | 401 403 409 422 404 409 503 413 429 403 403 503 |
| EP-279 | PATCH | `/api/v1/ticket-fields/:id` | 更新（ticket-fields）— チケットの設定を整える（種別・状態 | A118 | 1 | member | C2 | 401 403 404 422 409 409 409 409 503 413 429 403 403 503 |
| EP-280 | DELETE | `/api/v1/ticket-fields/:id` | 削除（ticket-fields）— チケットの設定を整える（種別・状態 | A118 | 1 | member | C2 | 401 403 404 422 503 429 403 403 503 |
| EP-281 | POST | `/api/v1/ticket-fields/order` | 作成・実行（ticket-fields）— チケットの設定を整える（種別 | A118 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-282 | PATCH | `/api/v1/ticket_decisions/:id` | 更新（ticket_decisions）— 決定を記録する（AI の候補 | A108 | 1 | member | C2 | 401 403 404 422 409 503 413 429 403 403 503 |
| EP-283 | POST | `/api/v1/ticket_draft_conversations` | 作成・実行（ticket_draft_conversations）— 自 | A20 A99 | 1 | member | C2 C3 C4 | 401 403 409 422 403 503 413 429 502 403 403 503 |
| EP-284 | POST | `/api/v1/ticket_draft_conversations/:id/adopt` | 作成・実行（ticket_draft_conversations）— 自 | A20 A99 | 1 | member | C2 C3 C4 | 401 403 404 409 422 409 503 413 429 502 403 403 503 |
| EP-285 | POST | `/api/v1/ticket_draft_conversations/:id/messages` | 作成・実行（ticket_draft_conversations）— 自 | A20 A99 | 1 | member | C2 C3 C4 | 401 403 404 409 422 403 409 409 503 413 429 502 403 403 503 |
| EP-286 | PATCH | `/api/v1/ticket_handovers/:id` | 更新（ticket_handovers）— 渡されたものを受ける／断る（ | A110 | 2 | member | C2 C6 | 401 403 404 422 409 413 429 403 403 503 |
| EP-287 | POST | `/api/v1/ticket_handovers/:id/claim` | 作成・実行（ticket_handovers）— 上から配る（人・グルー | A111 | 1 | member | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-288 | POST | `/api/v1/ticket_handovers/:id/remind` | 作成・実行（ticket_handovers）— 上から配る（人・グルー | A111 A51 | 1 | member | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-289 | POST | `/api/v1/ticket_handovers/:id/withdraw` | 作成・実行（ticket_handovers）— 上から配る（人・グルー | A111 A48 A51 | 1 | member | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-290 | POST | `/api/v1/ticket_imports` | 作成・実行（ticket_imports）— チケットを作る（画面で・下 | A99 | 1 | member | C2 C4 | 401 403 409 422 413 429 403 403 503 |
| EP-291 | GET | `/api/v1/ticket_imports/:id` | 取得（ticket_imports）— チケットを作る（画面で・下書きか | A99 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-292 | POST | `/api/v1/ticket_imports/:id/commit` | 作成・実行（ticket_imports）— チケットを作る（画面で・下 | A99 | 1 | member | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-293 | GET | `/api/v1/ticket_kinds` | 取得（ticket_kinds）— 振り分ける（責任者・期限・分類・親） | A103 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-294 | POST | `/api/v1/ticket_kinds` | 作成・実行（ticket_kinds）— チケットの設定を整える（種別・ | A118 | 1 | member | C2 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-295 | PATCH | `/api/v1/ticket_kinds/:id` | 更新（ticket_kinds）— チケットの設定を整える（種別・状態・ | A118 | 1 | member | C2 | 401 403 404 422 409 503 413 429 403 403 503 |
| EP-296 | DELETE | `/api/v1/ticket_kinds/:id` | 削除（ticket_kinds）— チケットの設定を整える（種別・状態・ | A118 | 1 | member | C2 | 401 403 404 422 409 409 503 429 403 403 503 |
| EP-297 | POST | `/api/v1/ticket_kinds/order` | 作成・実行（ticket_kinds）— チケットの設定を整える（種別・ | A118 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-298 | GET | `/api/v1/ticket_kinds/template-updates` | 取得（tenant_distributions）— 会社に届いていて、ま | A120 | 1 | member |  | 401 403 422 404 429 403 403 503 |
| EP-299 | POST | `/api/v1/ticket_kinds/template-updates/:id/apply` | 作成・実行（ticket_kinds）— ひな形の新しい版を取り込む | A120 | 1 | member | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-300 | DELETE | `/api/v1/ticket_links/:id` | 削除（ticket_links）— 振り分ける（責任者・期限・分類・親） | A103 | 1 | member | C2 | 401 403 404 422 503 429 403 403 503 |
| EP-301 | PATCH | `/api/v1/ticket_messages/:id` | 更新（ticket_messages）— チケットのスレッドで話す（@  | A107 | 1 | member | C2 C6 | 401 403 404 422 404 503 503 413 429 403 403 503 |
| EP-302 | DELETE | `/api/v1/ticket_messages/:id` | 削除（ticket_messages）— チケットのスレッドで話す（@  | A107 | 1 | member | C2 C6 | 401 403 404 422 503 503 429 403 403 503 |
| EP-303 | POST | `/api/v1/ticket_messages/:id/star` | 作成・実行（ticket_messages）— チケットのスレッドで話す | A107 | 1 | member | C2 C6 | 401 403 404 409 422 503 503 413 429 403 403 503 |
| EP-304 | GET | `/api/v1/ticket_milestones` | 取得（ticket_milestones）— チケットの設定を整える（種 | A118 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-305 | POST | `/api/v1/ticket_milestones` | 作成・実行（ticket_milestones）— チケットの設定を整え | A118 | 1 | member | C2 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-306 | PATCH | `/api/v1/ticket_milestones/:id` | 更新（ticket_milestones）— チケットの設定を整える（種 | A118 | 1 | member | C2 | 401 403 404 422 409 503 413 429 403 403 503 |
| EP-307 | DELETE | `/api/v1/ticket_milestones/:id` | 削除（ticket_milestones）— チケットの設定を整える（種 | A118 | 1 | member | C2 | 401 403 404 422 409 409 503 429 403 403 503 |
| EP-308 | POST | `/api/v1/ticket_milestones/order` | 作成・実行（ticket_milestones）— チケットの設定を整え | A118 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-309 | GET | `/api/v1/ticket_priorities` | 取得（ticket_priorities）— チケットの設定を整える（種 | A118 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-310 | POST | `/api/v1/ticket_priorities` | 作成・実行（ticket_priorities）— チケットの設定を整え | A118 | 1 | member | C2 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-311 | PATCH | `/api/v1/ticket_priorities/:id` | 更新（ticket_priorities）— チケットの設定を整える（種 | A118 | 1 | member | C2 | 401 403 404 422 409 409 503 413 429 403 403 503 |
| EP-312 | DELETE | `/api/v1/ticket_priorities/:id` | 削除（ticket_priorities）— チケットの設定を整える（種 | A118 | 1 | member | C2 | 401 403 404 422 409 409 409 503 429 403 403 503 |
| EP-313 | POST | `/api/v1/ticket_priorities/order` | 作成・実行（ticket_priorities）— チケットの設定を整え | A118 | 1 | member | C2 | 401 403 409 422 503 413 429 403 403 503 |
| EP-314 | GET | `/api/v1/ticket_stages` | 取得（ticket_stages）— 振り分ける（責任者・期限・分類・親 | A103 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-315 | POST | `/api/v1/ticket_stages` | 作成・実行（ticket_stages）— チケットの設定を整える（種別 | A118 | 1 | member | C2 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-316 | PATCH | `/api/v1/ticket_stages/:id` | 更新（ticket_stages）— チケットの設定を整える（種別・状態 | A118 | 1 | member | C2 | 401 403 404 422 409 409 503 413 429 403 403 503 |
| EP-317 | DELETE | `/api/v1/ticket_stages/:id` | 削除（ticket_stages）— チケットの設定を整える（種別・状態 | A118 | 1 | member | C2 | 401 403 404 422 409 409 503 429 403 403 503 |
| EP-318 | POST | `/api/v1/ticket_stages/order` | 作成・実行（ticket_stages）— チケットの設定を整える（種別 | A118 | 1 | member | C2 | 401 403 409 422 409 503 413 429 403 403 503 |
| EP-319 | GET | `/api/v1/tickets` | 取得（tickets）— チケットの一覧を見る（自分に関わるもの・すべて | A113 A58 A99 | 1 | member |  | 401 403 422 409 429 403 403 503 |
| EP-320 | POST | `/api/v1/tickets` | 作成・実行（tickets）— 過去のチケットを複製して作る／見本のチケ | A129 A98 A99 | 1 | member | C2 | 401 403 409 422 404 409 409 409 409 409 409 404 409 404 409 409 409 413 429 403 403 503 |
| EP-321 | GET | `/api/v1/tickets/:id` | 取得（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-322 | PATCH | `/api/v1/tickets/:id` | 更新（tickets）— 振り分ける（責任者・期限・分類・親）。AI と | A103 A113 A115 A17 | 1 | member | C2 | 401 403 404 422 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 409 422 422 422 503 503 404 409 409 413 429 403 403 503 |
| EP-323 | DELETE | `/api/v1/tickets/:id` | 削除（tickets）— チケットを消す・アーカイブする（子孫の扱いを決 | A116 | 1 | member | C2 | 401 403 404 422 409 503 429 403 403 503 |
| EP-324 | GET | `/api/v1/tickets/:id/agent-session` | 取得（tickets）— 自分の AI に指示する・相談する（会話・添付 | A20 | 1 | member | C4 | 401 403 404 422 503 429 502 403 403 503 |
| EP-325 | POST | `/api/v1/tickets/:id/agent-session/apply` | 作成・実行（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member | C2 | 401 403 404 409 422 413 429 403 403 503 |
| EP-326 | POST | `/api/v1/tickets/:id/agent-session/messages` | 作成・実行（tickets）— 自分の AI に指示する・相談する（会話 | A20 A91 | 1 | member | C2 C3 C4 C5 | 401 403 404 409 422 409 503 413 429 502 403 403 503 |
| EP-327 | GET | `/api/v1/tickets/:id/artifacts` | 取得（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-328 | POST | `/api/v1/tickets/:id/attachments` | 作成・実行（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member | C2 C4 | 401 403 404 409 422 413 429 403 403 503 |
| EP-329 | PATCH | `/api/v1/tickets/:id/body` | 更新（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member | C2 | 401 403 404 422 409 409 503 413 429 403 403 503 |
| EP-330 | GET | `/api/v1/tickets/:id/claude-run` | 取得（tickets）— AI に任せる | A104 | 1 | member |  | 401 403 404 422 503 429 502 403 403 503 |
| EP-331 | POST | `/api/v1/tickets/:id/claude-run` | 作成・実行（tickets）— AI に任せる | A104 | 1 | member | C2 C3 C5 | 401 403 404 409 422 409 409 503 413 429 502 403 403 503 |
| EP-332 | POST | `/api/v1/tickets/:id/complete` | 作成・実行（tickets）— 完了にする | A106 | 1 | member | C2 C6 | 401 403 404 409 422 409 422 503 413 429 403 403 503 |
| EP-333 | GET | `/api/v1/tickets/:id/decisions` | 取得（ticket_decisions）— チケットの決定を見る（生きて | A108 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-334 | POST | `/api/v1/tickets/:id/decisions` | 作成・実行（tickets）— 決定を記録する（AI の候補を確定・直接 | A108 | 1 | member | C2 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-335 | POST | `/api/v1/tickets/:id/delegate` | 作成・実行（tickets）— AI に任せる | A104 | 1 | member | C2 C3 C5 | 401 403 404 409 422 409 413 429 502 403 403 503 |
| EP-336 | GET | `/api/v1/tickets/:id/delete-preview` | 取得（tickets）— チケットを消す・アーカイブする（子孫の扱いを決 | A116 | 1 | member |  | 401 403 404 422 503 429 403 403 503 |
| EP-337 | POST | `/api/v1/tickets/:id/dry-run` | 作成・実行（tickets）— 試し打ちする（宛先を自分に差し替えて確か | A105 | 1 | member | C1 C2 C6 | 401 403 404 409 422 409 409 409 503 413 429 502 403 403 503 |
| EP-338 | GET | `/api/v1/tickets/:id/guest-shares` | 取得（tickets）— チケットをゲストのグループに見せる | A123 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-339 | PATCH | `/api/v1/tickets/:id/guest-shares` | 更新（tickets）— チケットをゲストのグループに見せる | A123 | 1 | member | C2 C6 | 401 403 404 422 409 413 429 403 403 503 |
| EP-340 | GET | `/api/v1/tickets/:id/handover-preview` | 取得（tickets）— 上から配る（人・グループへ）／引き継ぐ（他の人 | A111 A48 A51 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-341 | GET | `/api/v1/tickets/:id/handovers` | 取得（ticket_handovers）— チケットの渡しの今と前の渡し | A110 A51 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-342 | POST | `/api/v1/tickets/:id/handovers` | 作成・実行（tickets）— 上から配る（人・グループへ）／上へ上げる | A111 A112 A48 A51 | 1 | member | C2 C6 | 401 403 404 409 422 413 429 403 403 503 |
| EP-343 | GET | `/api/v1/tickets/:id/item-changes` | 取得（ticket_messages）— 項目の変更の点と、比べる 2  | A101 | 1 | member |  | 401 403 404 422 404 503 429 403 403 503 |
| EP-344 | POST | `/api/v1/tickets/:id/item-changes/restore` | 作成・実行（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member | C2 | 401 403 404 409 422 404 409 409 503 413 429 403 403 503 |
| EP-345 | GET | `/api/v1/tickets/:id/kind-change-preview` | 取得（tickets）— 振り分ける（責任者・期限・分類・親）。AI と | A103 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-346 | GET | `/api/v1/tickets/:id/links` | 取得（ticket_links）— チケットのつながり（関連・派生元）を | A103 | 1 | member |  | 401 403 404 422 404 503 429 403 403 503 |
| EP-347 | POST | `/api/v1/tickets/:id/links` | 作成・実行（tickets）— 振り分ける（責任者・期限・分類・親）。A | A103 | 1 | member | C2 | 401 403 404 409 422 404 503 413 429 403 403 503 |
| EP-348 | POST | `/api/v1/tickets/:id/messages` | 作成・実行（tickets）— チケットのスレッドで話す（@ で知らせる | A107 | 1 | member | C2 C6 | 401 403 404 409 422 404 409 409 409 409 422 404 503 503 413 429 403 403 503 |
| EP-349 | GET | `/api/v1/tickets/:id/references` | 取得（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-350 | POST | `/api/v1/tickets/:id/restore` | 作成・実行（tickets）— チケットを消す・アーカイブする（子孫の扱 | A116 | 2 | member | C2 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-351 | GET | `/api/v1/tickets/:id/runs` | 取得（tickets）— AI に任せる | A104 | 1 | member |  | 401 403 404 422 429 502 403 403 503 |
| EP-352 | GET | `/api/v1/tickets/:id/test-specs` | 取得（test_specs）— チケットの確認項目を作った順に見る（文・ | A102 | 1 | member |  | 401 403 404 422 429 502 403 403 503 |
| EP-353 | POST | `/api/v1/tickets/:id/test-specs` | 作成・実行（tickets）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 409 422 503 413 429 502 403 403 503 |
| EP-354 | POST | `/api/v1/tickets/:id/test-specs/lint` | 作成・実行（tickets）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-355 | POST | `/api/v1/tickets/:id/test-specs/order` | 作成・実行（tickets）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 409 422 409 503 413 429 502 403 403 503 |
| EP-356 | POST | `/api/v1/tickets/:id/test-specs/suggest` | 作成・実行（tickets）— テスト仕様を作る（AI の案・抜けの点検 | A102 | 1 | member | C2 C3 | 401 403 404 409 422 413 429 502 403 403 503 |
| EP-357 | GET | `/api/v1/tickets/:id/timeline` | 取得（ticket_messages）— やり取りを新しい方から読む（前 | A107 | 1 | member |  | 401 403 404 422 429 403 403 503 |
| EP-358 | POST | `/api/v1/tickets/:id/timeline/seen` | 作成・実行（tickets）— チケットのスレッドで話す（@ で知らせる | A107 | 1 | member | C2 C6 | 401 403 404 409 422 503 413 429 403 403 503 |
| EP-359 | GET | `/api/v1/tickets/:id/versions` | 取得（ticket_section_versions）— 本文の版を新し | A101 | 1 | member |  | 401 403 404 422 404 503 429 403 403 503 |
| EP-360 | POST | `/api/v1/tickets/:id/versions/:v/restore` | 作成・実行（tickets）— チケットの中身（区画）を書く・直す | A101 | 1 | member | C2 | 401 403 404 409 422 404 409 409 503 413 429 403 403 503 |
| EP-361 | POST | `/api/v1/tickets/bulk` | 作成・実行（tickets）— 振り分ける（責任者・期限・分類・親）。A | A103 A113 | 1 | member | C2 | 401 403 409 422 413 429 403 403 503 |
| EP-362 | GET | `/api/v1/workspace` | 取得（workspace）— 会社の設定を決める | A75 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-363 | PATCH | `/api/v1/workspace` | 更新（workspace）— 会社の設定を決める | A75 | 1 | member | C2 | 401 403 422 413 429 403 403 503 |
| EP-364 | GET | `/api/v1/workspace/billing` | 取得（workspace）— プラン・利用量・請求書を見る | A69 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-365 | PATCH | `/api/v1/workspace/billing-contact` | 更新（workspace）— プラン・利用量・請求書を見る | A69 | 1 | member | C2 | 401 403 422 413 429 403 403 503 |
| EP-366 | POST | `/api/v1/workspace/deletion` | 作成・実行（workspace）— 会社の設定を決める | A75 | 1 | member | C2 | 401 403 409 422 403 503 413 429 403 403 503 |
| EP-367 | DELETE | `/api/v1/workspace/deletion` | 削除（workspace）— 会社の設定を決める | A75 | 1 | member | C2 | 401 403 403 409 503 429 403 403 503 |
| EP-368 | POST | `/api/v1/workspace/logo` | 作成・実行（workspace）— 会社の設定を決める | A75 | 1 | member | C2 | 401 403 409 422 413 422 502 503 413 429 403 403 503 |
| EP-369 | GET | `/api/v1/workspace/members` | 取得（workspace）— 人を招く（層・権限の束） | A36 | 1 | member |  | 401 403 422 429 403 403 503 |
| EP-370 | PATCH | `/api/v1/workspace/permissions` | 更新（workspace）— 会社の設定を決める | A75 | 1 | member | C2 | 401 403 422 403 503 413 429 403 403 503 |
| EP-371 | POST | `/api/v1/workspace/plan` | 作成・実行（workspace）— プラン・利用量・請求書を見る | A69 | 1 | member | C2 | 401 403 409 422 404 413 429 403 403 503 |
| EP-372 | GET | `/api/v1/workspace/plans` | 取得（workspace）— プラン・利用量・請求書を見る | A69 | 1 | member |  | 401 403 422 429 403 403 503 |

## 3. 画面 ↔ API カバレッジ

- 画面 34 ／ OK 33 ／ 未カバー ['legal']
- endpoint の無い行為（v1）['A137']

## 4. 逆カバレッジ（フィールド → 画面）

- 検査したフィールド 1224 ／ 内部専用 343 ／ どの画面にも出ない 0

## 5. 共通仕様

- 正常：`{ data, meta? }`。エラー：`{ error, code, message, details?, retry_after_sec? }`
- 401 未認証／403 権限なし／404 無い（存在を漏らさない）／409 二重／422 入力（表記ゆらぎはサーバーで正規化）／429 レート／502 外部の失敗（信号なし終了を成功にしない）
- ヘッダー：Authorization: Bearer / Content-Type: application/json / X-Request-ID / Idempotency-Key（POST）

## 6. 変更履歴

- v1.0 2026-12-11 凍結（endpoints 372）
