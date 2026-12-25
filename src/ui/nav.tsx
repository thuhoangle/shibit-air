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

const TABS = [
  { to: "/", name: "Hôm nay", Icon: HomeIcon },
  { to: "/giac-ngu", name: "Giấc ngủ", Icon: SleepIcon },
  { to: "/van-dong", name: "Vận động", Icon: MoveIcon },
  { to: "/xu-huong", name: "Xu hướng", Icon: TrendIcon },
  { to: "/cong-viec", name: "Công việc", Icon: WorkIcon },
  { to: "/cai-dat", name: "Cài đặt", Icon: SettingsIcon },
] as const satisfies readonly { to: Path; name: string; Icon: typeof HomeIcon }[];

const PARENT_TAB: Partial<Record<Path, Path>> = { "/chu-ky": "/", "/canh-bao": "/" };

export function Nav({ path }: { readonly path: Path }) {
  const current = PARENT_TAB[path] ?? path;
  return (
    <nav className="nav" aria-label="Điều hướng">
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
    </nav>
  );
}
