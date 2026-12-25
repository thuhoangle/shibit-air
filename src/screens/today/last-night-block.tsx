import type { Health } from "#app/derive/health.ts";
import { type LastNight, readLastNight } from "#app/derive/last-night.ts";
import { Link } from "#app/ui/link.tsx";

function subtitle(night: LastNight): string {
  if (night.status === "no-night") return "Chưa có số của đêm qua.";
  if (night.status === "not-enough-data") {
    return `Cần thêm ${night.need - night.have} đêm để biết thói quen của bạn.`;
  }
  if (night.status === "unclear") return "Chưa đủ số để so đêm qua với mọi đêm.";
  return night.differences.length === 0
    ? "Đêm qua giống mọi đêm của bạn."
    : "Những lúc đêm qua lệch khỏi thói quen của bạn";
}

export function LastNightBlock({ health }: { readonly health: Health }) {
  const night = readLastNight(health);
  const differences = night.status === "ok" ? night.differences : [];
  return (
    <section className="night-block" aria-label="Khác mọi ngày">
      <h2 className="block-title">Khác mọi ngày</h2>
      <p className="block-note">{subtitle(night)}</p>
      {differences.length > 0 && (
        <Link to="/giac-ngu" className="night-rows">
          {differences.map(({ time, title, usual }) => (
            <span key={title} className="night-row">
              <span className="night-time">{time}</span>
              <span>
                <span className="night-title">{title}</span>
                <span className="block-note">{usual}</span>
              </span>
            </span>
          ))}
        </Link>
      )}
    </section>
  );
}
