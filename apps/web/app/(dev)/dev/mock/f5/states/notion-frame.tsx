"use client";
// 段 6・段 7 の下絵（f5 の TicketPage・f6 の Page）のチケットの詳細の器を、K-1454 の詳細（Notion の頁の作法・answer=995d11b3a16a）の列にそろえる。
//   本番 ticket-detail.tsx と同じ器：div.k-detail.k-nsplit > section.k-root.k-nsplit-main > article.k-nticket（上の行 → 題名 → 属性の並び → 帯 → 本文 → 結果）。
//   列の幅・余白は notion.css の .k-nticket が決める（PM の決め：前の段の下絵 f5・f6 の幅を K-1454 の詳細の列の幅にそろえる）。
//   部品は features/F4/doc/notion の PageTop・InlineTitle・PropRow（K-1454 の下絵 v104-notion と同じ物）。種別と状態の札は呼び手が渡す（K-1439 の色の札）
import { CalendarDays, CircleDot, Tag, User } from "lucide-react";
import type { ReactNode } from "react";
import { InlineTitle, PageTop, PropRow } from "@/features/F4/doc/notion/notion-parts";
import "@/features/F4/doc/notion/notion.css";
import "@/features/F4/create-ticket/ticket-detail.css";

export interface NotionColumnProps {
  title: string;
  /** 属性「状態」の値（段の札・段のメニュー） */
  stage: ReactNode;
  /** 属性「種別」の値（種別の札） */
  kind: ReactNode;
  assignee: string;
  start: string;
  due: string;
  /** 題名の下・属性の上（やり取りへ飛ぶ印など） */
  afterTitle?: ReactNode;
  /** 属性の並びの下（帯・本文・結果の場所） */
  children: ReactNode;
  /** チケット 1 枚の下（子チケット・つながりのカード） */
  below?: ReactNode;
}

/** 詳細の左の列（題名の id は ticket-title・区画の aria-labelledby が指す） */
export function NotionColumn(p: NotionColumnProps) {
  return (
    <section className="k-root k-nsplit-main" aria-labelledby="ticket-title">
      <article className="k-nticket">
        <PageTop />
        <InlineTitle id="ticket-title" value={p.title} editable={false} />
        {p.afterTitle}
        <section className="k-props" aria-label="属性">
          <PropRow icon={CircleDot} name="状態" propKey="stage">
            {p.stage}
          </PropRow>
          <PropRow icon={User} name="担当者" propKey="assignee">
            <span>{p.assignee}</span>
          </PropRow>
          <PropRow icon={Tag} name="種別" propKey="kind">
            {p.kind}
          </PropRow>
          <PropRow icon={CalendarDays} name="期限" propKey="due">
            <span>{p.due}</span>
          </PropRow>
          <PropRow icon={CalendarDays} name="開始日" propKey="start">
            <span>{p.start}</span>
          </PropRow>
        </section>
        {p.children}
      </article>
      {p.below}
    </section>
  );
}

/** 本文の場所（本番の BodyBlock と同じ箱） */
export function NotionBody({ children }: { children: ReactNode }) {
  return (
    <section className="k-f4d-body-wrap k-detail-body" aria-label="本文">
      <div className="k-detail-doc">{children}</div>
    </section>
  );
}
