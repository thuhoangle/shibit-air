import { KIND_NAMES, type WorkSlot, type Workday } from "#app/derive/work.ts";
import { arcPath, arcPoint } from "#app/ui/curve.ts";
import { clockOf } from "#shared/format.ts";
import type { CalendarLabel } from "#shared/snapshot.ts";

const SLOT_GAP = 2.4;
const KINDS = ["work", "personal"] as const satisfies readonly CalendarLabel[];

type Props = {
  readonly day: Workday;
  readonly slots: readonly WorkSlot[];
  readonly selected: WorkSlot;
};

const ARC_WORDS = [
  { kind: "work", words: "đoạn đậm là họp" },
  { kind: "personal", words: "đoạn tím là việc cá nhân" },
  { kind: null, words: "đoạn trắng là trống" },
] as const;

function describeArc({ start, end }: Workday, slots: readonly WorkSlot[]): string {
  return [
    `Ngày làm việc từ ${clockOf(start)} đến ${clockOf(end)} theo đường mặt trời`,
    ...ARC_WORDS.filter(({ kind }) => slots.some((slot) => slot.kind === kind)).map(
      ({ words }) => words,
    ),
  ].join(", ");
}

function Legend({ slots }: Pick<Props, "slots">) {
  return (
    <div className="arc-legend" aria-hidden="true">
      {KINDS.filter((kind) => slots.some((slot) => slot.kind === kind)).map((kind) => (
        <span key={kind}>
          <span className={`kind-dot ${kind}`} />
          {KIND_NAMES[kind]}
        </span>
      ))}
    </div>
  );
}

export function SunArc({ day, slots, selected }: Props) {
  const { start, end, now } = day;
  const share = (minute: number) => (minute - start) / (end - start);
  const [sunX, sunY] = arcPoint(share(now));
  const isUp = now >= start && now <= end;
  const hasPersonal = slots.some(({ kind }) => kind === "personal");
  return (
    <>
      <svg
        role="img"
        aria-label={describeArc(day, slots)}
        viewBox="0 0 342 206"
        className="fluid sun-arc"
      >
        <defs>
          <radialGradient id="sun-glow">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.35" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path className="day-arc" d={arcPath(0, 1)} />
        {slots.map((slot) => {
          const gap = Math.min(SLOT_GAP, (slot.end - slot.start) / 4);
          const state = slot === selected ? " selected" : "";
          return (
            <path
              key={slot.id}
              className={`slot-arc ${slot.phase} ${slot.kind ?? ""}${state}`}
              d={arcPath(share(slot.start + gap), share(slot.end - gap))}
            />
          );
        })}
        {isUp && (
          <>
            <circle cx={sunX} cy={sunY} r="46" fill="url(#sun-glow)" />
            <circle className="sun" cx={sunX} cy={sunY} r="17" />
          </>
        )}
        <text x="25" y="203" textAnchor="middle">
          {clockOf(start)}
        </text>
        <text x="317" y="203" textAnchor="middle">
          {end === 1440 ? "24:00" : clockOf(end)}
        </text>
      </svg>
      {hasPersonal && <Legend slots={slots} />}
    </>
  );
}
