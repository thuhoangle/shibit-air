import { useMemo } from "react";
import { readHealth } from "#app/derive/health.ts";
import { SCREENS, type ScreenProps } from "#app/screens/index.ts";
import { type Loading, useStore } from "#app/store.ts";
import { Nav } from "#app/ui/nav.tsx";
import { usePath } from "#app/ui/router.ts";
import { useClock } from "#app/ui/use-clock.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const WAITING: Record<Exclude<Loading["status"], "ready">, string> = {
  loading: "Đang lấy số của bạn…",
  refused: "Tài khoản này chưa được mời vào app.",
  failed: "Chưa lấy được số. Kiểm tra mạng rồi thử lại.",
};

type ReadyProps = Pick<ScreenProps, "actions"> & { readonly snapshot: Snapshot };

function Ready({ snapshot, actions }: ReadyProps) {
  const now = useClock();
  const path = usePath();
  const health = useMemo(() => readHealth(snapshot, now), [snapshot, now]);
  const CurrentScreen = SCREENS[path];
  return (
    <>
      <CurrentScreen health={health} actions={actions} />
      <Nav path={path} />
    </>
  );
}

export function App() {
  const { state, saveFailed, reload, actions } = useStore();
  if (state.status !== "ready") {
    return (
      <main className="waiting" aria-busy={state.status === "loading"}>
        <output>{WAITING[state.status]}</output>
        {state.status === "failed" && (
          <button type="button" className="button" onClick={reload}>
            Thử lại
          </button>
        )}
      </main>
    );
  }
  return (
    <>
      <Ready snapshot={state.snapshot} actions={actions} />
      {saveFailed && (
        <p className="toast" role="alert">
          Chưa lưu được. App đang hiện lại bản đã lưu.
        </p>
      )}
    </>
  );
}
