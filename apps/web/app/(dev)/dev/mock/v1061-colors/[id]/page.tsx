import { MockView } from "../render";

// 色のタグの下絵の 1 つの状態（/dev/mock/v1061-colors/<id>）。明るい／暗いは外の layout が cookie から <html data-theme> に付ける
export default async function MockV1061ColorsState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div data-mock={id}>
      <MockView id={id} />
    </div>
  );
}
