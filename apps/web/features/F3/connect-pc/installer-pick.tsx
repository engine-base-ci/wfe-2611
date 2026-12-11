// つなぐ小窓の 1 段目の受け取る（K-1512・下絵 parts-v105.tsx の InstallerPick・WinGuide を移した）。
//   端末の OS を見て 1 つ（Mac は Universal 1 本・D-191.4）。分からなければ Mac 用と Windows 用の 2 つ。
//   WinGuide：署名の無い Windows 用を開くときの 2 つの警告の越え方（Mac は pc-row-parts.tsx の OsWarning・D-191.22）
import { Button } from "@/components/k";
import type { Os } from "./connect-dialog";
import type { Device3 } from "./usable";

export interface InstallerPickProps {
  device: Device3;
  /** 答えを待っている間（押せない） */
  busy?: boolean;
  onTake: (os: Os) => void;
  /** 「ほかの PC 用」（2 つの形に替える） */
  onOther: () => void;
}

export function InstallerPick({ device, busy = false, onTake, onOther }: InstallerPickProps) {
  if (device === "unknown")
    return (
      <>
        <div className="k-v105-take">
          <Button
            variant="outlined"
            className="k-pc-btn"
            data-take="mac"
            aria-label="Mac 用を受け取る"
            loading={busy}
            onClick={() => onTake("mac")}
          >
            Mac 用
          </Button>
          <Button
            variant="outlined"
            className="k-pc-btn"
            data-take="win"
            aria-label="Windows 用を受け取る"
            loading={busy}
            onClick={() => onTake("win")}
          >
            Windows 用
          </Button>
        </div>
        <p className="k-v105-take-meta">この PC の種類が分からないので、使う PC に合う方を選んでください</p>
      </>
    );
  const label = device === "win" ? "Windows 用を受け取る" : "Mac 用を受け取る";
  const meta =
    device === "mac"
      ? "Apple シリコンと Intel のどちらの Mac でも動きます"
      : "Windows 10・11（64 ビット）用を選びました";
  return (
    <>
      <div className="k-v105-take">
        <Button className="k-pc-btn" data-take={device} loading={busy} onClick={() => onTake(device)}>
          {label}
        </Button>
      </div>
      <p className="k-v105-take-meta">
        {meta} ・{" "}
        <button type="button" className="k-v105-link" onClick={onOther}>
          ほかの PC 用
        </button>
      </p>
    </>
  );
}

export function WinGuide({ open = true }: { open?: boolean }) {
  return (
    <details className="k-pc-os-warning" data-os-warning open={open}>
      <summary>「一般的にダウンロードされていません」「PC が保護されました」と出たとき</summary>
      <div className="k-pc-os-warning-body">
        <p>
          Windows 用はまだ署名が無いため、初めて開くときに 2 回止められます。<b>中身の問題ではありません。</b>1
          回越えれば次からは出ません。
        </p>
        <div data-os-warning-os="win">
          <b className="k-pc-os-warning-os">ブラウザ（「一般的にダウンロードされていません」）</b>
          <ol>
            <li>ダウンロードの行の「…」→「保存」を押す（Edge は続けて「保持する」）</li>
          </ol>
        </div>
        <div data-os-warning-os="win">
          <b className="k-pc-os-warning-os">Windows（「Windows によって PC が保護されました」）</b>
          <ol>
            <li>「詳細情報」を押す</li>
            <li>「実行」を押す</li>
          </ol>
        </div>
      </div>
    </details>
  );
}
