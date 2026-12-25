import { type PointerEvent, useState } from "react";
import {
  type Drag,
  type Grip,
  type SleepView,
  arcMinuteAt,
  arcShare,
  dragTo,
  heldNight,
  startDrag,
} from "#app/derive/settings.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import { arcPath, arcPoint } from "#app/ui/curve.ts";
import type { Settings } from "#shared/settings.ts";

type Props = ScreenProps & { readonly view: SleepView };

type Held = {
  readonly drag: Drag;
  /** Distance between finger and handle when it was picked up. */
  readonly offset: number;
  readonly minute: number;
  readonly before: Partial<Settings>;
};

const GRIPS: readonly Grip[] = ["bed", "wake"];

function minuteUnder(event: PointerEvent<HTMLElement>): number {
  const box = event.currentTarget.parentElement?.getBoundingClientRect();
  if (!box) return 0;
  const scale = 342 / box.width;
  return arcMinuteAt((event.clientX - box.left) * scale, (event.clientY - box.top) * scale);
}

function useDrag({ health, actions, view }: Props) {
  const [held, setHeld] = useState<Held | null>(null);
  const { settings } = health.snapshot;
  const save = (change: Partial<Settings>, key: Drag["key"]) => {
    if (change[key] !== settings[key]) actions.saveSettings(change);
  };
  const handlers = (grip: Grip) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || held) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const drag = startDrag(health, grip);
      const minute = view.night[grip];
      const before = { [drag.key]: settings[drag.key] };
      setHeld({ drag, minute, before, offset: minute - minuteUnder(event) });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (held?.drag.grip !== grip) return;
      const { minute, change } = dragTo(held.drag, minuteUnder(event) + held.offset);
      setHeld({ ...held, minute });
      save(change, held.drag.key);
    },
    onPointerUp: () => setHeld(null),
    onPointerCancel: () => {
      if (held) save(held.before, held.drag.key);
      setHeld(null);
    },
  });
  const night = held ? heldNight(view.night, held.drag.grip, held.minute) : view.night;
  return { night, handlers };
}

function ArcDrawing({
  night,
  view,
}: {
  readonly night: SleepView["night"];
  readonly view: SleepView;
}) {
  const [bed, wake] = [arcShare(night.bed), arcShare(night.wake)];
  const event = night.event === null ? null : arcShare(night.event);
  const [eventX, eventY] = arcPoint(event ?? 0);
  const preparation = event === null ? "" : `, đoạn hồng cam là chuẩn bị trước ${view.eventTime}`;
  return (
    <svg
      className="fluid"
      role="img"
      aria-label={`Từ 20:00 đến 12:00, đoạn chàm là ngủ tới ${view.wakeTime}${preparation}`}
      viewBox="0 0 342 206"
    >
      <path className="arc-base" d={arcPath(0, 1)} />
      <path className="arc-sleep" d={arcPath(bed, wake)} />
      {event !== null && (
        <>
          <path className="arc-preparation" d={arcPath(wake, event)} />
          <text
            className="arc-event"
            x={171 + (eventX - 171) * 1.22}
            y={180 + (eventY - 176) * 1.22}
            textAnchor="middle"
          >
            {view.eventTime}
          </text>
        </>
      )}
      <text x="25" y="203" textAnchor="middle">
        20:00
      </text>
      <text x="317" y="203" textAnchor="middle">
        12:00
      </text>
    </svg>
  );
}

export function SleepArc(props: Props) {
  const { view } = props;
  const { night, handlers } = useDrag(props);
  return (
    <div className="sleep-arc">
      <ArcDrawing night={night} view={view} />
      <div className="sleep-arc-centre">
        <span>Dậy lúc</span>
        <strong>{view.wakeTime}</strong>
        <span>{view.reason}</span>
      </div>
      {GRIPS.map((grip) => {
        const [x, y] = arcPoint(arcShare(night[grip]));
        return (
          <span
            key={grip}
            className={`sleep-grip ${grip}`}
            aria-hidden="true"
            style={{ left: `${(x / 342) * 100}%`, top: `${(y / 206) * 100}%` }}
            {...handlers(grip)}
          >
            <span />
          </span>
        );
      })}
    </div>
  );
}
