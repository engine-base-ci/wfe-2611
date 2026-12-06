// 外枠と第 2 ナビの行き先を next/link に渡す型（typedRoutes の Route）にする 1 か所（K-1340）。
//   行き先は nav-model.ts・呼ぶ側の hrefs・BUILT_ROUTES の字で来るので、型の上では Route と言えない。ここでだけ言い替える
import type { Route } from "next";

export function routeOf(href: string): Route {
  return href as Route;
}
