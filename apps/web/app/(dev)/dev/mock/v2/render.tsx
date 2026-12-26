"use client";
// まだ無い画面 36 個の下絵の描き手（K-2000）：画面の SCREEN（features/V2/<画面>/mock.tsx）の状態を外枠に載せるだけ。
import type { Theme } from "@/lib/theme";
import { Frame } from "./frame";
import { SCREENS } from "./registry";

export function MockView({ screen, state, theme }: { screen: string; state: string | undefined; theme: Theme }) {
  const s = SCREENS[screen];
  if (!s) return null;
  const st = s.states.find((x) => x.key === state) ?? s.states[0];
  if (!st) return null;
  return (
    <Frame screen={s} theme={theme}>
      {st.render()}
    </Frame>
  );
}
