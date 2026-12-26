// 問い合わせに付けるファイルの持ち方（聞く小窓 K-953 と、返事を書く欄 K-1942 が同じ物を使う）。
//   付けた時に確かめ（種類・大きさ・数）、通った物だけ上げる先へ送る。上げている間は uploading（送れない）。
//   ids は上げ終えて誤りの無い物の id（口の attachment_ids）。reset は送った後に空に戻す
import { useRef, useState } from "react";
import { fileProblem, fileSize } from "./ask-shape";
import { uploadAttachment } from "./use-ask";
import type { AskFile } from "./views";

interface FileRow extends AskFile {
  key: number;
  id?: string;
}

export interface AskFiles {
  files: readonly AskFile[];
  uploading: boolean;
  ids: () => string[];
  pick: (picked: File[]) => void;
  reset: () => void;
}

export function useAskFiles(): AskFiles {
  const [files, setFiles] = useState<readonly FileRow[]>([]);
  const nextKey = useRef(0);
  /** 今付いている（付けている途中も含む）数。続けて付けたときも数え違えないよう、描く前の値を持つ */
  const kept = useRef(0);

  const patch = (key: number, next: Partial<FileRow>): void =>
    setFiles((rows) => rows.map((r) => (r.key === key ? { ...r, ...next } : r)));

  const pick = (picked: File[]): void => {
    const rows: FileRow[] = [];
    const go: { key: number; file: File }[] = [];
    for (const file of picked) {
      const key = nextKey.current++;
      const why = fileProblem(file, kept.current);
      if (why) {
        rows.push({ key, name: file.name, size: fileSize(file.size), error: why });
        continue;
      }
      kept.current += 1;
      rows.push({ key, name: file.name, size: fileSize(file.size), pending: true });
      go.push({ key, file });
    }
    setFiles((now) => [...now, ...rows]);
    for (const { key, file } of go) {
      void uploadAttachment(file).then((r) => {
        if (r.ok) {
          patch(key, { pending: false, id: r.id });
          return;
        }
        kept.current -= 1;
        patch(key, { pending: false, error: r.text });
      });
    }
  };

  return {
    files,
    uploading: files.some((f) => f.pending),
    ids: () => files.flatMap((f) => (f.id && !f.error ? [f.id] : [])),
    pick,
    reset: () => {
      kept.current = 0;
      setFiles([]);
    },
  };
}
