import "#app/styles/today-work.css";
import type { Health } from "#app/derive/health.ts";
import { WORK_WIDTH, type WorkCard, readWorkCard } from "#app/derive/today-work.ts";
import { Link } from "#app/ui/link.tsx";

const FREE_LABEL_ROOM = 42;

function DayStrip({ day }: { readonly day: NonNullable<WorkCard["day"]> }) {
  const { bars, now, labels, next, summary } = day;
  return (
    <svg className="fluid work-strip" role="img" aria-label={summary} viewBox="0 0 342 102">
      <rect className="hours" y="24" width={WORK_WIDTH} height="52" rx="16" />
      {bars.map(({ x, width, kind }) => (
        <rect
          key={`${kind}-${x}`}
          className={kind}
          x={x}
          y="24"
          width={width}
          height="52"
          rx={Math.min(14, width / 2)}
        />
      ))}
      {bars
        .filter(({ kind, width }) => kind === "free" && width >= FREE_LABEL_ROOM)
        .map(({ x, width }) => (
          <text key="free" className="strong" x={x + width / 2} y="55" textAnchor="middle">
            Trống
          </text>
        ))}
      {now && (
        <g className="now">
          <rect x={now.x - 1.5} y="16" width="3" height="68" rx="1.5" />
          <text x={now.labelX} y="11" textAnchor="middle">
            {now.label}
          </text>
        </g>
      )}
      <g className="work-hours">
        <text y="98">{labels.start}</text>
        {next && (
          <text x={next.x} y="98">
            {next.label}
          </text>
        )}
        <text x={WORK_WIDTH} y="98" textAnchor="end">
          {labels.end}
        </text>
      </g>
    </svg>
  );
}

export function WorkBlock({ health }: { readonly health: Health }) {
  const { headline, advice, problem, choose, day } = readWorkCard(health);
  return (
    <Link to={day ? "/cong-viec" : "/cai-dat"} className="work-block">
      <span className="work-head">
        <span className="block-title">Công việc</span>
        {day && <span className="block-note">{day.aside}</span>}
      </span>
      {day && <DayStrip day={day} />}
      <span className="work-headline">{headline}</span>
      <span className="block-note">{advice}</span>
      {problem && <span className="block-note work-problem">{problem}</span>}
      {!day && <span className="work-choose">{choose}</span>}
    </Link>
  );
}
