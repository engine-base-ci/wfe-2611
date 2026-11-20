// 区画を直す口（K-432）・版を読む／戻す口（K-433）の試験の土台。本物の Postgres と、チケットを作る口（K-60）の振る舞いに、
// 段 5 の口の hooks のファイル（apps/api/src/hooks/ticket-sections.ts・ticket-versions.ts の register・K-326）を足して返す。
//   足すのは最初の要求の前に 1 回だけ（試験の準備で読まない：実装の前に、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   試験の道具なので、実装する人は変えない（D-128.125）。
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { Hook } from "../../../src/contract/deps.js";
import { makeFixture, type Fixture } from "../fixture.js";

export type SectionHooksFile = "ticket-sections" | "ticket-versions";

type Registered = { register: { make: (d: unknown) => Record<string, Hook> } };
const LOADERS: Record<SectionHooksFile, () => Promise<unknown>> = {
  "ticket-sections": () => import("../../../src/hooks/ticket-sections.js"),
  "ticket-versions": () => import("../../../src/hooks/ticket-versions.js"),
};

export async function makeSectionFixture(files: SectionHooksFile[]): Promise<Fixture> {
  const f = await makeFixture([ticketHooks]);
  let loading: Promise<void> | null = null;
  const load = async (): Promise<void> => {
    for (const name of files) {
      const m = (await LOADERS[name]()) as Registered;
      Object.assign(f.hooks, m.register.make({ appPool: f.pool }));
    }
  };
  const base = f.req;
  f.req = async (method, path, o) => {
    await (loading ??= load());
    return base(method, path, o);
  };
  return f;
}
