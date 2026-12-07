"use client";
// 打ちながら絞る欄の動き（v1.0.4 の要望 R1・PM の決め 2026-12-02・K-1398）。探す欄はどれもこの 1 つを使う（design-system §10）。
//   正本：04_design/DESIGN-kaname.md の Components「探す欄（見た目と動き）」
//   ・打った字は手元ですぐ替わる。外（口・URL）へは打つのをやめて wait ms で 1 回だけ渡す（画面の中で絞る欄は wait=0）
//   ・日本語の変換中は渡さない。確定（compositionend）で、字が替わっていなくても待ちを始め直す
//   ・前後の空白を落として渡す・欄は 100 字まで
//   ・空にしたら待たずにすぐ渡す（全部に戻す）・Enter は待ちを飛ばしてすぐ渡す（変換中の Enter は何もしない）。同じ字なら渡し直さない
//   ・渡すときはいつも最新の onQuery（待ちの間に外の絞りが替わっても、その絞りに字を足して渡す）
//   ・外の値（URL の q など）が替わり、最後に渡した字と違えば欄の字を外の値にする（焦点は動かさない）
import { useEffect, useRef, useState, type CompositionEvent, type KeyboardEvent } from "react";

export const LIVE_QUERY_WAIT_MS = 300;
export const LIVE_QUERY_MAX = 100;

const clip = (v: string): string => [...v].slice(0, LIVE_QUERY_MAX).join("");

export interface LiveQuery {
  /** 欄に出す字 */
  text: string;
  /** 欄に渡す props（value・onChange・変換・Enter） */
  input: {
    value: string;
    onChange: (e: { target: { value: string } }) => void;
    onCompositionStart: (e: CompositionEvent) => void;
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => void;
    onKeyDown: (e: KeyboardEvent) => void;
  };
}

/**
 * @param onQuery 外へ渡す（前後の空白を落とした字）。いつも最新の物を使う
 * @param wait 打つのをやめてから渡すまでの ms（既定 LIVE_QUERY_WAIT_MS）
 * @param external 外の値（URL の q など）。最後に渡した字と違う値に替わったら欄の字をこれにする
 */
export function useLiveQuery(onQuery: (q: string) => void, wait = LIVE_QUERY_WAIT_MS, external = ""): LiveQuery {
  const [text, setText] = useState(() => clip(external));
  // 変換中かどうか（ref は同期の読み・state は待ちの effect の依存に入れて確定のたびに待ちを始め直す）
  const composingRef = useRef(false);
  const [composing, setComposing] = useState(false);
  // 確定のたびに 1 つ増やす（字が同じでも待ちの effect を走らせる）
  const [commits, setCommits] = useState(0);
  const sent = useRef(external.trim());
  const latest = useRef(onQuery);
  useEffect(() => {
    latest.current = onQuery;
  });

  const send = (v: string) => {
    const q = v.trim();
    if (q === sent.current) return;
    sent.current = q;
    latest.current(q);
  };
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  // 外の値が替わった：最後に渡した字と違えば欄の字を合わせる
  useEffect(() => {
    const q = external.trim();
    if (q === sent.current) return;
    sent.current = q;
    setText(clip(external));
  }, [external]);

  useEffect(() => {
    if (composing) return;
    const q = text.trim();
    if (q === "" || wait === 0) {
      sendRef.current(q);
      return;
    }
    const t = window.setTimeout(() => sendRef.current(q), wait);
    return () => window.clearTimeout(t);
  }, [text, wait, composing, commits]);

  return {
    text,
    input: {
      value: text,
      onChange: (e) => setText(clip(e.target.value)),
      onCompositionStart: () => {
        composingRef.current = true;
        setComposing(true);
      },
      onCompositionEnd: (e) => {
        composingRef.current = false;
        setComposing(false);
        setText(clip(e.currentTarget.value));
        setCommits((n) => n + 1);
      },
      onKeyDown: (e) => {
        if (e.key !== "Enter") return;
        if (e.nativeEvent.isComposing || composingRef.current) return;
        e.preventDefault();
        send(text);
      },
    },
  };
}
