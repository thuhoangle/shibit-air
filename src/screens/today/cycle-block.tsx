import "#app/styles/today-body.css";
import "#app/styles/today-cycle.css";
import type { Health } from "#app/derive/health.ts";
import { WAVE_PATH, readCycleCard } from "#app/derive/today-cycle.ts";
import { Link } from "#app/ui/link.tsx";

export function CycleBlock({ health }: { readonly health: Health }) {
  const { title, note, isEmpty, mark } = readCycleCard(health);
  return (
    <Link to="/chu-ky" className="body-block cycle">
      <span className="body-text">
        <span className="body-note">Chu kỳ</span>
        <span className={isEmpty ? "body-value plain" : "body-value"}>{title}</span>
        <span className="body-note">{note}</span>
      </span>
      {mark && (
        <svg aria-hidden="true" className="cycle-wave" viewBox="0 0 150 76">
          <defs>
            <linearGradient id="cycle-card">
              <stop offset="0" stopColor="#d93078" />
              <stop offset="0.3" stopColor="#ffa3c8" />
              <stop offset="0.5" stopColor="#9a78ee" />
              <stop offset="0.75" stopColor="#ff9a9f" />
            </linearGradient>
          </defs>
          <path d={WAVE_PATH} stroke="url(#cycle-card)" />
          <circle cx={mark[0]} cy={mark[1]} r="8" />
        </svg>
      )}
    </Link>
  );
}
