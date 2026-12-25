"use client";
// メンバーの 1 人の「所属しているグループ」（K-1702・T-67）。会社の行が先・ほかのグループが続く。値と押したときの関数を props で受けて描くだけ（口は呼ばない）。
//   会社の行：会社の名前とロゴ。会社そのものに所属する人は役割を 4 つから、ほかの人は「管理者」か「グループごと」から選ぶ。
//   管理者の間はグループの役割は効かないので、鍵の印にして会社の行からだけ変える（口は、管理者のグループの役割を選ぶと管理者から下げる）。
//   自分の所属と役割は変えられない。所属が 1 つだけなら外せない（どこにも所属しない形は無い・E-MEM-008）
import { Lock, Pencil, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Checkbox, Face, KSelect, NoticeBox } from "@/components/k";
import type { ColorKey } from "@/components/k/color-of";
import { GroupMark } from "@/components/k/color-tag";
import { CompanyMark } from "@/components/k/company-mark";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow } from "@/components/k/setting-parts";
import { ROLES, type RoleName } from "@/features/F10/members/person-row";
import type { BelongGroup, CompanyFace, MemberDetailData } from "./types";

export const SELF_GROUP = "自分のグループは、自分では変えられません";
const LAST_GROUP = "所属が 1 つだけなので外せません。先にほかのグループを足してください";
const SELF_ROLE = "自分では変えられません";
/** 会社の役割の欄で「管理者でない」を表す字（会社そのものに所属していない人） */
export const PER_GROUP = "グループごと";
/** 会社の行の役割の欄が待っている印（ほかの行は グループの id） */
export const COMPANY_ROW = "company";

/** 行の「編集」の id（その場の編集を閉じたとき焦点を戻す所） */
export const editButtonId = (id: string): string => `belong-edit-${id}`;

const off = (title: string) => ({ "aria-disabled": true, tabIndex: -1, title }) as const;
const roleOptions = (names: readonly string[]) =>
  names.map((x) => ({ value: x, label: x, look: { kind: "role", name: x } as const }));

/** この区画で押せること。渡さない呼び方（下絵）は見た目だけ */
export interface BelongActs {
  /** その場の編集を開いているグループの id と、その中身 */
  editing?: string | null;
  form?: ReactNode;
  /** 答えを待っている役割の欄（COMPANY_ROW か グループの id） */
  roleBusy?: string | null;
  /** 開いた形で描く役割の欄（下絵） */
  roleOpen?: string;
  onEdit?: (g: BelongGroup) => void;
  onRemove?: (g: BelongGroup) => void;
  onRole?: (g: BelongGroup, to: RoleName) => void;
  /** 会社の行の役割。to は 4 つの役割か PER_GROUP */
  onCompanyRole?: (to: string) => void;
}

interface CardProps {
  d: MemberDetailData;
  company: CompanyFace;
  /** グループの札の色（左のメニューと同じ色） */
  toneOf: (id: string) => ColorKey;
  acts: BelongActs;
  /** 「＋ 兼ねるグループを足す」に付ける物 */
  also: Record<string, unknown>;
}

/** 替えられない役割（役割の札と鍵の印・訳はメンバーの一覧の自分の行と同じ形） */
function FixedRole({ role, why }: { role: string; why: string }) {
  return (
    <span className="k-f10m-role-fixed k-f10n-role" data-fixed="">
      <Face look={{ kind: "role", name: role }} />
      <span className="k-f10m-role-why" title={why}>
        <Lock size={12} aria-hidden="true" />
        <span className="sr-only">{why}</span>
      </span>
    </span>
  );
}

function CompanyRole({ d, acts }: Pick<CardProps, "d" | "acts">) {
  if (d.self) return <FixedRole role={d.admin ? "管理者" : (d.company?.role ?? "メンバー")} why={SELF_ROLE} />;
  const value = d.admin ? "管理者" : (d.company?.role ?? PER_GROUP);
  const options = d.company
    ? roleOptions(ROLES)
    : [
        ...roleOptions(["管理者"]),
        { value: PER_GROUP, label: PER_GROUP, look: { kind: "plain", name: PER_GROUP } as const },
      ];
  return (
    <span className="k-f10n-role">
      <KSelect
        size="row"
        labelHidden
        label={`${d.name}の会社全体の役割`}
        name="role-company"
        value={value}
        options={options}
        disabled={Boolean(acts.roleBusy)}
        onChange={(v) => (v && v !== value ? acts.onCompanyRole?.(v) : undefined)}
      />
    </span>
  );
}

function GroupRole({ d, g, acts }: Pick<CardProps, "d" | "acts"> & { g: BelongGroup }) {
  if (d.admin) return <FixedRole role="管理者" why={d.self ? SELF_ROLE : "会社全体の管理者"} />;
  if (d.self) return <FixedRole role={g.role} why={SELF_ROLE} />;
  return (
    <span className="k-f10n-role">
      <KSelect
        size="row"
        labelHidden
        label={`${d.name}の${g.name}での役割`}
        name={`role-${g.id}`}
        value={g.role}
        defaultOpen={acts.roleOpen === g.id}
        options={roleOptions(ROLES.filter((r) => r !== "管理者"))}
        disabled={Boolean(acts.roleBusy)}
        onChange={(v) => (v && v !== g.role ? acts.onRole?.(g, v as RoleName) : undefined)}
      />
    </span>
  );
}

/** 行の右の 2 つ（編集・外す） */
function RowActs({ d, g, name, acts }: Pick<CardProps, "d" | "acts"> & { g: BelongGroup; name: string }) {
  const only = d.groups.length + (d.company ? 1 : 0) === 1;
  const removable = d.self ? off(SELF_GROUP) : only ? off(LAST_GROUP) : { onClick: () => acts.onRemove?.(g) };
  return (
    <span className="k-f10n-btns">
      <RowButton
        id={editButtonId(g.id)}
        aria-label={`${name}の所属を編集`}
        aria-expanded={acts.editing === g.id}
        icon={<Pencil size={12} />}
        {...(d.self ? off(SELF_GROUP) : { onClick: () => acts.onEdit?.(g) })}
      >
        編集
      </RowButton>
      <RowButton aria-label={`${name}の所属を外す`} icon={<X size={12} />} {...removable}>
        外す
      </RowButton>
    </span>
  );
}

const Title = ({ name, primary }: { name: string; primary: boolean }) => (
  <span className="k-f10n-title">
    {name}
    {primary ? <Pill>主のグループ</Pill> : null}
  </span>
);

function companyDetail(d: MemberDetailData): string {
  if (d.admin) return "会社全体の管理者。メンバーを招く・役割を変える・設定を変えることができます";
  if (d.company) return "会社全体に所属。どのグループの物も、この役割で見られます";
  return "会社。役割は下のグループごとに決まります";
}

/** 会社の行。編集・外すは、会社そのものに所属する人だけ（ほかの人は会社の所属の行が無い） */
function CompanyRow({ d, company, acts }: Pick<CardProps, "d" | "company" | "acts">) {
  const g = d.company;
  return (
    <>
      <SettingRow
        icon={
          <span className="k-f10n-mark">
            <span className="k-f10n-company">
              <CompanyMark initial={company.initial} logoUrl={company.logoUrl} />
            </span>
          </span>
        }
        name={<Title name={company.name} primary={g?.primary === true} />}
        detail={companyDetail(d)}
        actions={
          <>
            <CompanyRole d={d} acts={acts} />
            {g ? <RowActs d={d} g={g} name={company.name} acts={acts} /> : <span className="k-f10n-btns" />}
          </>
        }
      />
      {g && acts.editing === g.id ? acts.form : null}
    </>
  );
}

function GroupRow({ d, g, tone, acts }: Pick<CardProps, "d" | "acts"> & { g: BelongGroup; tone: ColorKey }) {
  return (
    <>
      <SettingRow
        icon={
          <span className="k-f10n-mark">
            <GroupMark color={tone} className="k-inv-code">
              {g.code}
            </GroupMark>
          </span>
        }
        name={<Title name={g.name} primary={g.primary} />}
        actions={
          <>
            <GroupRole d={d} g={g} acts={acts} />
            <RowActs d={d} g={g} name={g.name} acts={acts} />
          </>
        }
      />
      {acts.editing === g.id ? acts.form : null}
    </>
  );
}

export function BelongCard({ d, company, toneOf, acts, also }: CardProps) {
  return (
    <SettingCard
      title="所属しているグループ"
      labelledBy="md-group"
      aside={<RowButton {...also}>＋ 兼ねるグループを足す</RowButton>}
    >
      <CompanyRow d={d} company={company} acts={acts} />
      {d.groups.map((g) => (
        <GroupRow key={g.id} d={d} g={g} tone={toneOf(g.id)} acts={acts} />
      ))}
      {d.groups.length === 0 ? <SettingNote>ほかのグループには、まだ入っていません</SettingNote> : null}
      {d.self ? <SettingNote>自分の役割とグループは、ほかの管理者が変えられます</SettingNote> : null}
    </SettingCard>
  );
}

export interface EditFormProps {
  /** 編集しているグループの名前（会社の行なら会社の名前） */
  name: string;
  /** 選んでいるグループの id */
  value: string;
  options: readonly { value: string; label: string }[];
  /** いまの主のグループの名前。編集しているのが主なら null（「主のグループにする」を出さない） */
  mainName: string | null;
  main: boolean;
  onGroup?: (id: string) => void;
  onMain?: (v: boolean) => void;
  onSave?: () => void;
  onCancel?: () => void;
  busy?: boolean;
  loading?: boolean;
  error?: string | null;
  /** 何も変えていない（保存は押せない） */
  unchanged?: boolean;
}

/** その場の編集：別のグループに替える・主のグループにする（役割は持って移る） */
export function EditForm(p: EditFormProps) {
  return (
    <li className="k-f10n-edit" role="group" aria-label={`${p.name}の所属を編集`}>
      {p.error ? <NoticeBox>{p.error}</NoticeBox> : null}
      <div className="k-f10n-edit-field">
        <KSelect
          label="グループ"
          name="edit-group"
          value={p.value}
          options={p.options.map((o) => ({ ...o, look: { kind: "plain", name: o.label } as const }))}
          description="別のグループを選ぶと、役割はそのままで移ります"
          disabled={Boolean(p.busy || p.loading)}
          onChange={(v) => (v ? p.onGroup?.(v) : undefined)}
        />
      </div>
      {p.mainName === null ? null : (
        <Checkbox
          checked={p.main}
          disabled={Boolean(p.busy)}
          description={`主のグループは 1 人に 1 つです。いまの主：${p.mainName}`}
          onChange={(e) => p.onMain?.(e.target.checked)}
        >
          主のグループにする
        </Checkbox>
      )}
      <div className="k-f10n-foot">
        <Button size="sm" loading={Boolean(p.busy)} disabled={Boolean(p.unchanged)} onClick={p.onSave}>
          本人確認して保存する
        </Button>
        <Button size="sm" variant="outlined" disabled={Boolean(p.busy)} onClick={p.onCancel}>
          やめる
        </Button>
      </div>
    </li>
  );
}
