import type { CyclePart, CycleView } from "#app/derive/sleep-night.ts";
import { Marker } from "#app/ui/marker.tsx";

const MOST_PER_MINUTE = 1.7;
/** Space above the labels in each row; both rows share one scale so their bars compare. */
const ROOM = { rem: 44, deep: 50 };
const FULL_WORDS_UP_TO = 4;
const EVERY_TIME_UP_TO = 5;

type BarProps = {
  readonly part: CyclePart;
  readonly kind: "rem" | "deep";
  readonly perMinute: number;
  readonly none: string;
};

function Bar({ part, kind, perMinute, none }: BarProps) {
  const { minutes, isCounted } = part;
  return (
    <span className="cycle-part">
      {minutes > 0 ? minutes : none}
      <span
        className={isCounted ? `cycle-bar stage-${kind}` : `cycle-bar stage-${kind} uncounted`}
        style={{ height: minutes * perMinute }}
      />
    </span>
  );
}

type Props = {
  readonly cycles: readonly CycleView[];
  readonly picked: number | null;
  readonly onPick: (cycle: number | null) => void;
};

export function CyclesView({ cycles, picked, onPick }: Props) {
  const longest = (kind: "rem" | "deep") =>
    Math.max(1, ...cycles.map((cycle) => cycle[kind].minutes));
  const perMinute = Math.min(
    MOST_PER_MINUTE,
    ROOM.rem / longest("rem"),
    ROOM.deep / longest("deep"),
  );
  const none = cycles.length > FULL_WORDS_UP_TO ? "0" : "không";
  const timeStep = cycles.length > EVERY_TIME_UP_TO ? 2 : 1;
  return (
    <div className={timeStep > 1 ? "cycles choices crowded" : "cycles choices"}>
      <Marker column={picked !== null && picked < cycles.length ? picked : null} />
      <span className="cycle-names" aria-hidden="true">
        <span>
          Ngủ mơ,<small>phút</small>
        </span>
        <span>
          Ngủ sâu,<small>phút</small>
        </span>
        <span>Bắt đầu</span>
      </span>
      {cycles.map(({ start, label, rem, deep }, index) => (
        <button
          key={start}
          type="button"
          className="cycle"
          aria-pressed={picked === index}
          aria-label={label}
          onClick={() => onPick(picked === index ? null : index)}
        >
          <Bar part={rem} kind="rem" perMinute={perMinute} none={none} />
          <Bar part={deep} kind="deep" perMinute={perMinute} none={none} />
          <span className="cycle-start">{index % timeStep === 0 && start}</span>
        </button>
      ))}
    </div>
  );
}
