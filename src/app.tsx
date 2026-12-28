import { useMemo } from "react";
import { type Health, readHealth } from "#app/derive/health.ts";
import { SCREENS, type ScreenProps } from "#app/screens/index.ts";
import { usePhoneTimeZone } from "#app/push.ts";
import { useSignedOutElsewhere } from "#app/sign-out.ts";
import { type Loading, type Store, useStore } from "#app/store.ts";
import { Nav } from "#app/ui/nav.tsx";
import { usePageFade } from "#app/ui/page-fade.ts";
import { usePageFocus } from "#app/ui/page-focus.ts";
import { useScrollRestoration } from "#app/ui/page-scroll.ts";
import { usePath, useSearch } from "#app/ui/router.ts";
import { useClock } from "#app/ui/use-clock.ts";
import { LOGIN_FAILURES, type LoginFailure } from "#shared/login-failure.ts";
import type { Snapshot } from "#shared/snapshot.ts";

const WAITING: Record<Exclude<Loading["status"], "ready">, string> = {
  loading: "Đang lấy số của bạn…",
  refused: "Tài khoản này chưa được mời vào app.",
  offline: "Đang mất mạng. Có mạng lại, app tự cập nhật.",
  "signed-out": "Đăng nhập để xem số của bạn.",
  failed: "Chưa lấy được số. Thử lại sau ít phút nhé.",
};

const LOGIN_FAILED: Record<LoginFailure, string> = {
  "not-ready": "App chưa sẵn sàng để đăng nhập.",
  unfinished: "Chưa đăng nhập được. Thử lại nhé.",
  "not-invited": WAITING.refused,
};

type ReadyProps = Pick<ScreenProps, "actions"> &
  Pick<Health, "missedRead"> & { readonly snapshot: Snapshot };

function Ready({ snapshot, missedRead, actions }: ReadyProps) {
  const now = useClock();
  const path = usePath();
  usePageFade(path);
  usePageFocus(path);
  useScrollRestoration();
  const health = useMemo(() => readHealth(snapshot, now, missedRead), [snapshot, now, missedRead]);
  const CurrentScreen = SCREENS[path];
  return (
    <>
      {/* Outside the screens: iOS drops a swipe that starts on a box it has only now been given. */}
      <div className="scroller">
        <CurrentScreen health={health} actions={actions} />
      </div>
      <Nav path={path} />
    </>
  );
}

type WaitingProps = Pick<Store, "reload"> & { readonly status: keyof typeof WAITING };

function SignInLink({ isRefused }: { readonly isRefused: boolean }) {
  return (
    <a className="button" href="/api/login">
      {isRefused ? "Chọn tài khoản khác" : "Đăng nhập bằng Google"}
    </a>
  );
}

function SignedOut() {
  const given = useSearch().get("dang-nhap");
  const failure = LOGIN_FAILURES.find((name) => name === given);
  return (
    <main className="waiting" aria-busy={false}>
      <output>{failure ? LOGIN_FAILED[failure] : WAITING["signed-out"]}</output>
      <SignInLink isRefused={failure === "not-invited"} />
    </main>
  );
}

function Waiting({ status, reload }: WaitingProps) {
  if (status === "signed-out") return <SignedOut />;
  return (
    <main className="waiting" aria-busy={status === "loading"}>
      <output>{WAITING[status]}</output>
      {(status === "failed" || status === "offline") && (
        <button type="button" className="button" onClick={reload}>
          Thử lại
        </button>
      )}
      {status === "refused" && <SignInLink isRefused />}
    </main>
  );
}

export function App() {
  const { state, saveFailed, reload, actions } = useStore();
  usePhoneTimeZone();
  useSignedOutElsewhere();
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
