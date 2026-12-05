import { MockStage } from "../mocks";

// v1.0.5 の下絵の 1 つの状態（/dev/mock/v105-claude-cards/<id>）。幅 約 700 と 375 の会話の枠を並べる（全画面の形は 広い と 375）。
//   ?theme=dark・?theme=light で枠の見た目を固定（無ければ頁の見た目に従う）
export default async function MockV105ClaudeCardState({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ theme?: string }>;
}) {
  const { id } = await params;
  const { theme } = await searchParams;
  return <MockStage id={id} theme={theme === "dark" || theme === "light" ? theme : undefined} />;
}
