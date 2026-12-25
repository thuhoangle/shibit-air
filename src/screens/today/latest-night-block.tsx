import type { LatestNight } from "#app/derive/latest-night.ts";
import { Link } from "#app/ui/link.tsx";

export function LatestNightBlock({ night }: { readonly night: LatestNight }) {
  const { morning, time, span, stages } = night;
  const [deep] = stages;
  const words = deep && [`${deep.name} ${deep.time}`, deep.usual].filter(Boolean).join(", ");
  return (
    <Link to="/giac-ngu" className="night-block latest">
      <span className="block-title">Đêm gần nhất có số</span>
      <span className="block-note">{morning}</span>
      <span className="latest-time">{time}</span>
      <span className="block-note">{words ? `${span}. ${words}.` : `${span}.`}</span>
    </Link>
  );
}
