"use client";
// 渡しの帯の種類ごとの中身（F8・段 9）。views.tsx の HandoverBand が描く。views.tsx から分けた（ファイルの大きさの上限・K-1486）。
//   値と動きは任意の props で受け、口は呼ばない。形は正本の部品（Band・BandLine・Button）だけ。値は正本のトークン（handover.css）だけ
import type { ReactNode } from "react";
import { Band, BandLine, Button } from "@/components/k";
import type { HandoverBandProps } from "./views";
import "./handover.css";

const btn = (label: string, variant: "primary" | "outlined" = "outlined"): ReactNode => (
  <Button key={label} size="sm" variant={variant}>
    {label}
  </Button>
);

/** 帯の種類（kind）ごとの題・従の字・既定のボタン。acts を渡すと既定のボタンを置き換える */
export function BandOf({ kind, who, at, reason, ask, due, carry, acts }: Omit<HandoverBandProps, "notice">) {
  switch (kind) {
    case "sending":
      return (
        <Band
          tone="wait"
          title={`${who}さんの返事を待っています（渡し中）`}
          sub={`返事の期限 ${due ?? ""} ・ 担当者は返事が来るまであなたのまま`}
          acts={acts ?? [btn("催促する"), btn("取り消す"), btn("別の人にする")]}
        >
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
          <BandLine>完了にする・消すと、この渡しは取り消され、相手にお知らせが届きます</BandLine>
        </Band>
      );
    case "receiving":
      return (
        <Band
          tone="approval"
          title={`${who}さんから、引き継いでほしいと頼まれています`}
          sub={`返事の期限 ${due ?? ""}${carry ? ` ・ ${carry}` : ""}`}
          acts={acts ?? [btn("断る"), btn("受ける", "primary")]}
        >
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
          {ask ? <BandLine>{`お願い：${ask}`}</BandLine> : null}
        </Band>
      );
    case "declined":
      return (
        <Band
          tone="danger"
          title={`${who}さんに断られました`}
          sub={at}
          acts={acts ?? [btn("閉じる"), btn("別の人にする", "primary")]}
        >
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
        </Band>
      );
    case "overdue":
      return (
        <Band
          tone="wait"
          title={`${who}さんの返事がまだありません`}
          sub={`返事の期限 ${due ?? ""} を過ぎました。${who}さんは今からでも受ける・断るを押せます`}
          acts={acts ?? [btn("取り消す"), btn("別の人にする"), btn("催促する", "primary")]}
        />
      );
    case "accepted":
    case "offer-accepted":
      return (
        <Band tone="ok" title="担当者になりました" sub={`${who}さんから引き継ぎ ・ ${at ?? ""}`}>
          {carry ? <BandLine>{carry}</BandLine> : null}
        </Band>
      );
    case "taken":
      return <Band tone="ok" title={`${who}さんが引き継ぎました`} sub={`${at ?? ""} ・ 担当者は${who}さんです`} />;
    case "gone":
      return (
        <Band tone="plain" title="この渡しは取り消されました" sub={`${who}さんが ${at ?? ""} に取り消し`}>
          <BandLine>あなたが答える必要はなくなりました</BandLine>
        </Band>
      );
    case "offered":
      return (
        <Band
          tone="approval"
          title={`${who}さんが、引き継ぎを申し出ています`}
          sub={at}
          acts={acts ?? [btn("断る"), btn("渡す", "primary")]}
        >
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
        </Band>
      );
    case "offering":
      return (
        <Band
          tone="wait"
          title={`${who}さんに引き継ぎを申し出ています`}
          sub={`担当者は返事が来るまで${who}さんのまま ・ ${at ?? ""}`}
          acts={acts ?? [btn("取り消す")]}
        >
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
        </Band>
      );
    case "offer-declined":
      return (
        <Band tone="danger" title={`${who}さんに断られました`} sub={at}>
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
        </Band>
      );
    case "distributed":
      return (
        <Band tone="info" title={`${who}さんから配られました`} sub={at}>
          <BandLine>{`理由：${reason ?? ""}`}</BandLine>
        </Band>
      );
    case "group":
      return (
        <Band
          tone="wait"
          title={`グループ「${who}」に配り中`}
          sub={`そのグループの人が担当を決めるまで、担当者はあなたのまま ・ ${at ?? ""}`}
          acts={acts ?? [btn("取り消す")]}
        />
      );
    case "read-failed":
      return (
        <Band tone="danger" role="alert" title="渡しの様子を読み込めませんでした" acts={acts ?? [btn("もう一度読む")]}>
          <BandLine>本文はそのまま読めます</BandLine>
        </Band>
      );
  }
}
