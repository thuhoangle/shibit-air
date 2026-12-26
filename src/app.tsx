import { useMemo } from "react";
import { type Health, readHealth } from "#app/derive/health.ts";
import { SCREENS, type ScreenProps } from "#app/screens/index.ts";
import { usePhoneTimeZone } from "#app/push.ts";
import { type Loading, type Store, useStore } from "#app/store.ts";
import { Nav } from "#app/ui/nav.tsx";
import { usePageFade } from "#app/ui/page-fade.ts";
import { usePageFocus } from "#app/ui/page-focus.ts";
import { usePath } from "#app/ui/router.ts";
import { useClock } from "#app/ui/use-clock.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const WAITING: Record<Exclude<Loading["status"], "ready">, string> = {
  loading: "Đang lấy số của bạn…",
  refused: "Tài khoản này chưa được mời vào app.",
  offline: "Đang mất mạng. Có mạng lại, app tự cập nhật.",
  "signed-out": "App đã hết hạn đăng nhập.",
  failed: "Chưa lấy được số. Thử lại sau ít phút nhé.",
};

type ReadyProps = Pick<ScreenProps, "actions"> &
  Pick<Health, "missedRead"> & { readonly snapshot: Snapshot };

function Ready({ snapshot, missedRead, actions }: ReadyProps) {
  const now = useClock();
  const path = usePath();
  usePageFade(path);
  usePageFocus(path);
  const health = useMemo(() => readHealth(snapshot, now, missedRead), [snapshot, now, missedRead]);
  const CurrentScreen = SCREENS[path];
  return (
    <>
      <CurrentScreen health={health} actions={actions} />
      <Nav path={path} />
    </>
  );
}

type WaitingProps = Pick<Store, "reload"> & { readonly status: keyof typeof WAITING };

function Waiting({ status, reload }: WaitingProps) {
  return (
    <main className="waiting" aria-busy={status === "loading"}>
      <output>{WAITING[status]}</output>
      {(status === "failed" || status === "offline") && (
        <button type="button" className="button" onClick={reload}>
          Thử lại
        </button>
      )}
      {status === "signed-out" && (
        <a className="button" href="/">
          Đăng nhập lại
        </a>
      )}
    </main>
  );
}

export function App() {
  const { state, saveFailed, reload, actions } = useStore();
  usePhoneTimeZone();
  if (state.status !== "ready") return <Waiting status={state.status} reload={reload} />;
  return (
    <>
      <Ready {...state} actions={actions} />
      {saveFailed && (
        <p className="toast" role="alert">
          Chưa lưu được. App đang hiện lại bản đã lưu.
        </p>
      )}
    </>
  );
}
