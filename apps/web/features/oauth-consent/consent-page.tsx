"use client";
// K-1515 Claude を Kaname につなぐ許可の画面（/oauth/consent・A13 の続き・画面の ID は login）。状態ごとに views を出すだけ（動きは use-consent.ts）
import { StepUp } from "@/features/F1/security/step-up";
import {
  BAD_BODY,
  BAD_HEADING,
  BAD_TITLE,
  EXPIRED_BODY,
  EXPIRED_TITLE,
  NO_WS_BODY,
  NO_WS_TITLE,
  READ_FAILED_TITLE,
  STEP_UP_REASON,
} from "./caps";
import { useConsent } from "./use-consent";
import { Consent, ConsentBad, ConsentChecking, ConsentDone } from "./views";

export function ConsentPage({ request, error }: { request: string | null; error: string | null }) {
  const s = useConsent(request, error);
  const v = s.view;
  switch (v.kind) {
    case "checking":
      return <ConsentChecking />;
    case "bad":
      return (
        <ConsentBad
          heading={BAD_HEADING}
          title={BAD_TITLE}
          body={BAD_BODY}
          action="Kaname を開く"
          onAction={s.openHome}
        />
      );
    case "expired":
      return (
        <ConsentBad
          heading={BAD_HEADING}
          title={EXPIRED_TITLE}
          body={EXPIRED_BODY}
          action="Kaname を開く"
          onAction={s.openHome}
        />
      );
    case "readFailed":
      return <ConsentBad title={READ_FAILED_TITLE} body={v.message} action="もう一度読む" onAction={s.reload} />;
    case "noWs":
      return (
        <ConsentBad
          title={NO_WS_TITLE}
          body={NO_WS_BODY}
          action={`断って ${v.data.client.name} に戻る`}
          onAction={() => s.decide("deny")}
          error={s.error}
          busy={s.busy === "deny"}
        />
      );
    case "done":
      return <ConsentDone clientName={v.clientName} allowed={v.allowed} onBack={s.goBack} />;
    case "ready":
      return (
        <Consent
          clientName={v.data.client.name}
          redirectHost={v.data.client.redirectHost}
          who={v.who}
          workspaces={v.data.workspaces}
          selected={s.selected ?? v.data.workspaces[0]!}
          off={s.off}
          mode={s.mode}
          onMode={s.pickMode}
          busy={s.busy}
          error={s.error}
          notes={s.notes}
          onPick={s.pick}
          onAllow={() => s.decide("allow")}
          onDeny={() => s.decide("deny")}
          onSwitch={s.switchAccount}
        >
          <StepUp
            open={s.stepUp}
            reason={STEP_UP_REASON}
            screenId="login"
            onDone={s.stepUpDone}
            onCancel={s.stepUpCancel}
          />
        </Consent>
      );
  }
}
