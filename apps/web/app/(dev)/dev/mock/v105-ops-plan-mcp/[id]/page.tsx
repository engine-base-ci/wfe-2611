import { MockView } from "../render";

// v1.0.5 T9 の下絵の 1 つの状態（/dev/mock/v105-ops-plan-mcp/<id>）
export default async function MockV105OpsPlanMcpState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div data-mock={id}>
      <MockView id={id} />
    </div>
  );
}
