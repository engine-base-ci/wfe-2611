import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { MOCKS } from "../mocks";
import { MockView } from "../render";

// まだ無い画面の下絵の 1 つ（/dev/mock/v2/<id>?state=<状態>・K-2000）
export default async function MockV2State({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  const { id } = await params;
  const { state } = await searchParams;
  const m = MOCKS.find((x) => x.id === id);
  if (!m) notFound();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div data-mock={id} data-state={state ?? "default"}>
      <MockView screen={m.screen} state={state} theme={theme} />
    </div>
  );
}
