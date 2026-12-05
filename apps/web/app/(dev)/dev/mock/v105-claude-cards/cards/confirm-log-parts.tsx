"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd2）：カード「確かめ」「記録」だけが使う小さな部品。共通の形（Card・CardHead・Facts・Acts・Why・Sent・CardState・CardSkel）は ../frame の物を使う。
//   候補 ChangeVal … 前 → 後（直す案・直した後・記録の変わった中身で同じ形。T12・T13 で共通）
//   候補 FieldMark … 値の横の短い印（「直しました」・欄の誤り）
import type { ReactNode } from "react";
import "./confirm-log.css";

export interface Change {
  name: string;
  before: string;
  after: string;
}

export function ChangeVal({ c }: { c: Change }) {
  return (
    <span className="ccl-change">
      <span className="ccl-before">{c.before}</span>
      <span className="ccl-arrow" aria-label="から">
        →
      </span>
      <span className="ccl-after">{c.after}</span>
    </span>
  );
}

export function FieldMark({ tone, children }: { tone: "fixed" | "bad"; children: ReactNode }) {
  return (
    <span className="ccl-mark" data-tone={tone}>
      {children}
    </span>
  );
}
