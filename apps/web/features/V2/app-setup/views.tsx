"use client";
// アプリと通知 /settings/app（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。
//   区画は 3 つ：PC（Bridge の窓）・スマホ（ストアのアプリと端末）・通知（どの端末に何を届けるか）。
//   通知の表はチケットの一覧と同じ表（ListTable）。出来事は決まった数行なので、絞り込みと検索は付けない
import { Smartphone } from "lucide-react";
import { Badge, Button, Callout, Checkbox, PageBody } from "@/components/k";
import { PageHeader, Row, Section } from "@/components/k";
import { type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Card, Item, KV, List, Note, Stack, Text } from "@/features/V2/parts";

export type DeviceState = "許可あり" | "許可待ち" | "許可なし" | "まだ入れていない";
const DEVICE_TONE: Record<DeviceState, BadgeTone> = {
  許可あり: "success",
  許可待ち: "progress",
  許可なし: "danger",
  まだ入れていない: "neutral",
};

export interface DeviceView {
  id: string;
  name: string;
  note: string;
  state: DeviceState;
}

export interface NotifyRow {
  id: string;
  event: string;
  phone: boolean;
  pc: boolean;
  mail: boolean;
}

export interface PermissionNotice {
  kind: "pending" | "denied";
  title: string;
  body: string;
  act: string;
}

export interface AppSetupViewProps {
  /** PC の欄（名前と中身）：Bridge・画面・通知 */
  pc: readonly { k: string; v: string }[];
  devices: readonly DeviceView[];
  /** 通知の表の、スマホの列の名前（例「iPhone」） */
  phoneName: string;
  notify: readonly NotifyRow[];
  /** 通知の許可を待っている・許可が無い ときの知らせ（スマホの区画の上） */
  permission?: PermissionNotice;
  /** インターネットにつながっていない（上に注意・書く操作は押せない） */
  offline?: boolean;
}

function notifyColumns(phoneName: string, readOnly: boolean): ListColumn<NotifyRow>[] {
  const box = (row: NotifyRow, where: string, on: boolean) => (
    <Checkbox aria-label={`${row.event}：${where}`} defaultChecked={on} disabled={readOnly} />
  );
  return [
    { key: "event", header: "出来事", cell: (r) => r.event },
    { key: "phone", header: phoneName, cell: (r) => box(r, phoneName, r.phone) },
    { key: "pc", header: "PC（Bridge）", cell: (r) => box(r, "PC（Bridge）", r.pc) },
    { key: "mail", header: "メール", cell: (r) => box(r, "メール", r.mail) },
  ];
}

export function AppSetupView(p: AppSetupViewProps) {
  const offline = p.offline === true;
  return (
    <PageBody labelledBy="app-setup-title">
      <PageHeader
        id="app-setup-title"
        title="アプリと通知"
        sub="PC は Bridge の窓・スマホはストアのアプリで開き、承認待ち・AI の停止・お知らせを受け取る端末を整えます"
      />
      {offline ? (
        <Section label="つながりの状態">
          <Callout tone="warn" title="つながっていません">
            インターネットにつながっていません。最後に見た「今日」「タスク」「承認待ち」は読めます。書くのはつながってからです。
          </Callout>
        </Section>
      ) : null}
      <Section title="PC">
        <Stack gap="sm">
          <Note>Bridge の窓で開きます。画面はブラウザと同じものです。</Note>
          <KV items={p.pc} />
          <Row>
            <Button variant="outlined">Bridge の窓で開く</Button>
          </Row>
        </Stack>
      </Section>
      <Section title="スマホ">
        <Stack gap="sm">
          {p.permission ? (
            <Card title={p.permission.title} tone={p.permission.kind === "denied" ? "warning" : "quiet"}>
              <Text>{p.permission.body}</Text>
              <Row>
                <Button variant={p.permission.kind === "pending" ? "primary" : "outlined"}>{p.permission.act}</Button>
              </Row>
            </Card>
          ) : null}
          <Note>App Store／Google Play のアプリです。同じアカウントでログインすると、通知の端末に加わります。</Note>
          <List label="スマホの端末">
            {p.devices.map((d) => (
              <Item
                key={d.id}
                lead={<Smartphone size={16} aria-hidden="true" />}
                title={d.name}
                note={d.note}
                side={<Badge tone={DEVICE_TONE[d.state]}>{d.state}</Badge>}
                {...(d.state === "まだ入れていない" ? { tone: "quiet" as const } : {})}
              />
            ))}
          </List>
          <Row>
            <Button variant="outlined">App Store で開く</Button>
            <Button variant="outlined">Google Play で開く</Button>
          </Row>
        </Stack>
      </Section>
      <Section title="通知">
        <Stack gap="sm">
          <Note>出来事ごとに、届ける端末に印を付けて保存します。</Note>
          <ListTable
            label="出来事ごとの通知の届け先"
            columns={notifyColumns(p.phoneName, offline)}
            rows={p.notify}
            rowKey={(r) => r.id}
          />
          <Row>
            <Button disabled={offline}>保存する</Button>
          </Row>
          <Note>
            つながっていない間は、最後に見た「今日」「タスク」「承認待ち」を読めます。書くのはつながってからです。
          </Note>
        </Stack>
      </Section>
    </PageBody>
  );
}
