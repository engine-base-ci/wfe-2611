// タスクの画面の上の小さい道しるべ（K-2001）：一覧・詰まっている・引き継げる仕事・行き先のないタスク の件数。見出しのすぐ下に置き、流しても動かない
import { Row, TextLink } from "@/components/k";

/** 画面の見出し（h1）の id */
export const TITLE_ID = "tasks-title";

export interface TasksNavData {
  current: "all" | "blocked" | "pool" | "orphan";
  blocked: number;
  pool: number;
  orphan: number;
}

export function TasksNav({ nav }: { nav: TasksNavData }) {
  const items = [
    { key: "all", label: "一覧", href: "/tasks" },
    { key: "blocked", label: `詰まっている ${nav.blocked}`, href: "/tasks?show=blocked" },
    { key: "pool", label: `引き継げる仕事 ${nav.pool}`, href: "/tasks?show=pool" },
    { key: "orphan", label: `行き先のないタスク ${nav.orphan}`, href: "/tasks?show=orphan" },
  ] as const;
  return (
    <nav aria-label="タスクの見方">
      <Row>
        {items.map((i) => (
          <TextLink key={i.key} href={i.href} aria-current={i.key === nav.current ? "page" : undefined}>
            {i.label}
          </TextLink>
        ))}
      </Row>
    </nav>
  );
}
