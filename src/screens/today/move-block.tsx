import "#app/styles/today-body.css";
import type { Health } from "#app/derive/health.ts";
import { readMoveCard } from "#app/derive/today-move.ts";
import { Link } from "#app/ui/link.tsx";
import { wholeNumber } from "#shared/format.ts";

export function MoveBlock({ health }: { readonly health: Health }) {
  const card = readMoveCard(health);
  if (!card) return null;
  return (
    <Link to="/van-dong" className="body-block move">
      <span className="body-text">
        <span className="body-note">{card.title}</span>
        <span className="body-value">{wholeNumber(card.total)} phút</span>
        <span className="body-note">{card.note}</span>
      </span>
      <svg
        className="move-dots"
        role="img"
        aria-label={card.summary}
        viewBox={`0 0 ${card.width} 28`}
        preserveAspectRatio="xMaxYMid meet"
      >
        {card.dots.map(({ x, r, isToday }) => (
          <circle key={x} className={isToday ? "today" : ""} cx={x} cy={27 - r} r={r} />
        ))}
      </svg>
    </Link>
  );
}
