import { MockView } from "../render";

// グレー表示の直しの下絵の 1 つの状態（/dev/mock/v107-gray/<id>）。明るい／暗いは外の layout が cookie から <html data-theme> に付ける
export default async function MockV107GrayState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div data-mock={id}>
      <MockView id={id} />
    </div>
  );
}
