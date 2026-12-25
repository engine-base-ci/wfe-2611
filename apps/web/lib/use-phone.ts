"use client";
// スマホの幅（767 以下）か。サーバーで描くときと最初の描画は、まだ分からない（null）。描いた後に今の幅に替え、幅が変われば追う
import { useEffect, useState } from "react";

const PHONE = "(max-width: 767px)";

/** スマホの幅か（読む前は null） */
export function usePhone(): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}
