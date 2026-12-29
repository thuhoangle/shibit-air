import { type CSSProperties, useState } from "react";
import { useChat } from "#app/chat.ts";
import {
  HomeIcon,
  MoveIcon,
  SettingsIcon,
  SleepIcon,
  TrendIcon,
  WorkIcon,
} from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import type { Path } from "#app/ui/router.ts";
import { Shiba } from "#app/ui/shiba.tsx";

const TABS = [
  { to: "/", name: "Hôm nay", Icon: HomeIcon },
  { to: "/giac-ngu", name: "Giấc ngủ", Icon: SleepIcon },
  { to: "/van-dong", name: "Vận động", Icon: MoveIcon },
  { to: "/xu-huong", name: "Xu hướng", Icon: TrendIcon },
  { to: "/cong-viec", name: "Công việc", Icon: WorkIcon },
  { to: "/cai-dat", name: "Cài đặt", Icon: SettingsIcon },
] as const satisfies readonly { to: Path; name: string; Icon: typeof HomeIcon }[];

const PARENT_TAB: Partial<Record<Path, Path>> = {
  "/chu-ky": "/",
  "/canh-bao": "/",
};

type Drop = { readonly column: number; readonly heading: "still" | "left" | "right" };

/** Remembers which way the highlight last moved, because its front edge moves first. In the chat no
    tab is current, and the highlight waits unseen where it was. */
function useDrop(column: number): Drop {
  const [drop, setDrop] = useState<Drop>({ column, heading: "still" });
  if (drop.column === column || column < 0) return drop;
  const next: Drop = { column, heading: column > drop.column ? "right" : "left" };
  setDrop(next);
  return next;
}

function AskButton({ isCurrent }: { readonly isCurrent: boolean }) {
  const isAnswering = useChat().status !== "idle";
  return (
    <Link
      to="/tro-chuyen"
      aria-label={isAnswering ? "Trò chuyện, đang trả lời" : "Trò chuyện"}
      aria-current={isCurrent ? "page" : undefined}
      className="ask-button"
    >
      <Shiba height={29} weight={isCurrent ? 2.6 : 2} />
      {isAnswering && <span className="ask-dot" />}
    </Link>
  );
}

export function Nav({ path }: { readonly path: Path }) {
  const current = PARENT_TAB[path] ?? path;
  const tab = TABS.findIndex(({ to }) => to === current);
  const { column, heading } = useDrop(tab);
  return (
    <nav className="nav" aria-label="Điều hướng">
      <div className="nav-bar">
        <div className="nav-tabs">
          <span
            aria-hidden="true"
            className={`tab-drop ${heading}${tab < 0 ? " away" : ""}`}
            style={{ "--column": Math.max(column, 0), "--columns": TABS.length } as CSSProperties}
          />
          {TABS.map(({ to, name, Icon }) => {
            const isCurrent = to === current;
            return (
              <Link
                key={to}
                to={to}
                aria-label={name}
                aria-current={to === path ? "page" : undefined}
                className={isCurrent ? "tab current" : "tab"}
              >
                <Icon size={25} weight={isCurrent ? 2.6 : 2} />
              </Link>
            );
          })}
        </div>
      </div>
      <AskButton isCurrent={path === "/tro-chuyen"} />
    </nav>
  );
}
