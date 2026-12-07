// K-1519 カードを #root に描く入口。描画の例外は空白にせず「カードを表示できませんでした」に替える（G-15）。
//   字と余白は Kaname の正本（k-tokens.css）・部品の見た目（k.css）、その上で Claude の色と字に向け直す（theme.css）
import { Component, type ErrorInfo, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/k-tokens.css";
import "@/components/k/k.css";
import "./theme.css";
import { Card, CardState } from "./parts";

function Failed() {
  return (
    <Card state="failed" mode="inline">
      <CardState title="カードを表示できませんでした">Claude の会話の中で開き直してください。</CardState>
    </Card>
  );
}

class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }
  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("[mcp-ui] カードの描画に失敗した", error, info.componentStack);
  }
  override render(): ReactNode {
    return this.state.broken ? <Failed /> : this.props.children;
  }
}

export function mountCard(Body: () => ReactElement): void {
  const el = document.getElementById("root");
  if (el === null) throw new Error("[mcp-ui] #root が無い");
  createRoot(el).render(
    <Guard>
      <Body />
    </Guard>,
  );
}

export { Failed as CardFailed };
