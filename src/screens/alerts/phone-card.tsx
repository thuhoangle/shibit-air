import { type PushProblem, usePush } from "#app/push.ts";
import { Card } from "#app/ui/screen.tsx";
import { SwitchMark } from "#app/ui/switch.tsx";
import type { NoticeKind } from "#shared/push.ts";

const NOTICES: readonly { kind: NoticeKind; name: string; when: string }[] = [
  { kind: "bedtime", name: "Giờ ngủ tối nay", when: "Khoảng 1 tiếng trước giờ nên ngủ" },
  {
    kind: "body",
    name: "Cơ thể khác thường",
    when: "Khi từ 2 chỉ số ra ngoài mức quen",
  },
];

const PROBLEMS: Record<PushProblem, string> = {
  "not-installed": "Trên iPhone, thêm app ra màn hình chính rồi mở từ đó để bật.",
  "not-loaded": "Chưa xem được đang bật hay tắt. Kiểm tra mạng rồi bấm lại nhé.",
  "not-ready": "App chưa được cài để gửi thông báo.",
  denied: "iPhone đang chặn thông báo của app. Mở Cài đặt của iPhone để cho phép.",
  failed: "Chưa đổi được. Kiểm tra mạng rồi thử lại nhé.",
};

/** Without this, a page scrolled to its end moves the switch when the line under it goes away. */
function keepPageHeight(control: Element): void {
  const cards = control.closest<HTMLElement>(".cards");
  if (cards) cards.style.minHeight = `${cards.offsetHeight}px`;
}

export function PhoneCard() {
  const { status, switches, problem, isBusy, flip } = usePush();
  const isLocked = status === "loading" || status === "unavailable" || isBusy;
  return (
    <Card
      title="Khi nào thì báo"
      note="App chỉ gửi hai loại này tới điện thoại. Các điều khác nằm trong app."
      className="alert-rules"
    >
      {NOTICES.map(({ kind, name, when }) => (
        <button
          key={kind}
          type="button"
          role="switch"
          aria-checked={switches[kind]}
          aria-disabled={isLocked}
          className={status === "unavailable" ? "locked" : ""}
          onClick={({ currentTarget }) => {
            if (isLocked) return;
            keepPageHeight(currentTarget);
            flip(kind);
          }}
        >
          <span>
            <span className="rule-name">{name}</span>
            <span className="rule-when">{when}</span>
          </span>
          <SwitchMark on={switches[kind]} />
        </button>
      ))}
      <p className="phone-problem" aria-live="polite">
        {problem && PROBLEMS[problem]}
      </p>
    </Card>
  );
}
